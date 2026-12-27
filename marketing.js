import { query } from '../db/pool.js';
import { loadEnv } from '../config/env.js';
import { signUnsubscribeToken } from '../lib/security.js';
import { getSettingsRow, getWarmupStatus, isOptedOut, canOutreachLead, scoreSpam } from '../services/compliance.js';
import { sendEmail, sendWhatsAppMessage } from '../services/channels.js';
import { calculateQuote } from '../services/pricing.js';

function renderTemplate(str, vars) {
  return String(str || '').replace(/\{\{(\w+)\}\}/g, (_m, key) => (vars[key] != null ? String(vars[key]) : ''));
}

async function pickSubjectVariant(variants = []) {
  if (!variants.length) return { variant: 'A', subject: 'Real estate workflow automation' };
  const labels = variants.map((_, idx) => String.fromCharCode(65 + idx));
  const { rows } = await query(`SELECT variant, sent, replies FROM variant_stats WHERE variant = ANY($1::text[])`, [labels]);
  const statMap = Object.fromEntries(rows.map((r) => [r.variant, r]));

  // Epsilon-greedy (20% explore, 80% exploit best reply rate)
  if (Math.random() < 0.2 || rows.length === 0) {
    const idx = Math.floor(Math.random() * variants.length);
    return { variant: labels[idx], subject: variants[idx] };
  }
  let bestIdx = 0;
  let bestRate = -1;
  for (let i = 0; i < variants.length; i++) {
    const st = statMap[labels[i]];
    const rate = st && st.sent > 0 ? st.replies / st.sent : 0.05;
    if (rate > bestRate) {
      bestRate = rate;
      bestIdx = i;
    }
  }
  return { variant: labels[bestIdx], subject: variants[bestIdx] };
}

export async function marketingAgent({ params = {} }) {
  const env = loadEnv();
  const settings = await getSettingsRow();
  const dryRun = settings.mode !== 'live';
  const warmup = await getWarmupStatus(settings);
  const remainingToday = Math.max(0, warmup.capToday - warmup.sentToday);
  const maxSends = Math.min(remainingToday, Math.max(1, Number(params.maxSends) || remainingToday || 10));

  const { rows: seqRows } = await query(`SELECT * FROM sequences WHERE channel = 'email' AND active = TRUE LIMIT 1`);
  const sequence = seqRows[0];
  if (!sequence) {
    return { summary: 'No active email sequence found.', output: { enrolled: 0, sent: 0, simulated: 0 } };
  }
  const steps = Array.isArray(sequence.steps) ? sequence.steps : [];

  // 1. Auto-enroll qualified leads in discovered/enriched stage
  const { rows: candidates } = await query(
    `SELECT * FROM leads
     WHERE stage IN ('discovered', 'enriched')
       AND score >= $1
     ORDER BY score DESC
     LIMIT 30`,
    [Number(settings.min_lead_score)]
  );

  let enrolled = 0;
  let linkedinTasksCreated = 0;
  for (const lead of candidates) {
    if (await isOptedOut({ email: lead.email, phone: lead.phone })) {
      await query(`UPDATE leads SET stage = 'opted_out', updated_at = NOW() WHERE id = $1`, [lead.id]);
      continue;
    }
    await query(`UPDATE leads SET stage = 'enrolled', next_action_at = NOW(), updated_at = NOW() WHERE id = $1`, [lead.id]);
    enrolled += 1;

    // Create a compliant 1-click LinkedIn manual task (no ToS-violating LinkedIn bot)
    const { rows: existingLi } = await query(
      `SELECT id FROM outreach_messages WHERE lead_id = $1 AND channel = 'linkedin_task' LIMIT 1`,
      [lead.id]
    );
    if (existingLi.length === 0) {
      const liBody = `Hi ${lead.name || 'team'} at ${lead.company} — saw your agency in ${lead.city || lead.country}. We install turnkey real estate lead-routing & CRM automation suites (one-time setup, no monthly SaaS lock-in). Open to a 2-min workflow preview?`;
      await query(
        `INSERT INTO outreach_messages (lead_id, sequence_id, channel, step, subject, body, status, language, variant)
         VALUES ($1, $2, 'linkedin_task', 1, 'LinkedIn Manual Outreach', $3, 'manual_task', $4, 'LI')`,
        [lead.id, sequence.id, liBody, lead.language || 'en']
      );
      linkedinTasksCreated += 1;
    }
  }

  // 2. Dispatch due sequence steps respecting warm-up cap
  const { rows: dueLeads } = await query(
    `SELECT l.*,
            COALESCE((SELECT MAX(step) FROM outreach_messages om WHERE om.lead_id = l.id AND om.channel = 'email' AND om.status IN ('sent', 'simulated')), 0)::int AS last_step
     FROM leads l
     WHERE l.stage IN ('enrolled', 'contacted')
       AND (l.next_action_at IS NULL OR l.next_action_at <= NOW())
     ORDER BY l.score DESC
     LIMIT $1`,
    [Math.max(1, maxSends)]
  );

  let sent = 0;
  let simulated = 0;
  let blocked = 0;
  let whatsappSent = 0;

  for (const lead of dueLeads) {
    if (sent + simulated >= remainingToday && remainingToday > 0) break;
    if (remainingToday === 0 && !dryRun) break;

    const nextStepNum = Number(lead.last_step) + 1;
    const stepDef = steps.find((s) => Number(s.step) === nextStepNum);
    if (!stepDef) continue;

    if (await isOptedOut({ email: lead.email, phone: lead.phone })) {
      await query(`UPDATE leads SET stage = 'opted_out', updated_at = NOW() WHERE id = $1`, [lead.id]);
      blocked += 1;
      continue;
    }

    // Channel 1: Email
    if (lead.email) {
      const gate = canOutreachLead(lead, settings, 'email');
      const quote = await calculateQuote(lead.country || 'IN', 0);
      const gapSummary = (lead.tech_gaps && lead.tech_gaps.length > 0)
        ? `a few automation opportunities (${lead.tech_gaps.join(', ').replace(/_/g, ' ')})`
        : 'room to speed up buyer & seller inquiry response times';

      const picked = await pickSubjectVariant(stepDef.subjectVariants || []);
      const vars = {
        company: lead.company,
        name: lead.name || `${lead.company} team`,
        city: lead.city || lead.country,
        gap_summary: gapSummary,
        local_price: `${quote.currency} ${quote.listPrice.toLocaleString('en-US')}`,
        sender_name: settings.sender_name || 'Founder',
        company_name: settings.company_name || 'Global Real Estate Automation Studio'
      };

      const subject = renderTemplate(picked.subject, vars);
      const unsubToken = signUnsubscribeToken(lead.email, env.UNSUBSCRIBE_SECRET);
      const unsubUrl = `${env.APP_BASE_URL}/unsubscribe?t=${encodeURIComponent(unsubToken)}`;

      const footerLines = [
        '',
        '---',
        settings.ai_disclosure ? 'Disclosure: Sent via our AI-assisted client acquisition studio.' : null,
        settings.physical_address ? settings.physical_address : 'Physical business address configured in Settings',
        `To opt out immediately: ${unsubUrl}`
      ].filter((x) => x !== null);

      const fullBody = `${renderTemplate(stepDef.body, vars)}\n${footerLines.join('\n')}`;
      const spam = scoreSpam({ subject, body: fullBody });

      if (!gate.allowed || spam.verdict === 'blocked') {
        await query(
          `INSERT INTO outreach_messages (lead_id, sequence_id, channel, step, subject, body, status, spam_score, language, variant, block_reason)
           VALUES ($1, $2, 'email', $3, $4, $5, 'blocked', $6, $7, $8, $9)`,
          [lead.id, sequence.id, nextStepNum, subject, fullBody, spam.score, lead.language || 'en', picked.variant, !gate.allowed ? gate.reason : `Spam score ${spam.score}`]
        );
        blocked += 1;
        continue;
      }

      const sendRes = await sendEmail({
        to: lead.email,
        subject,
        text: fullBody,
        fromName: settings.sender_name,
        fromEmail: settings.sender_email,
        unsubscribeUrl: unsubUrl,
        dryRun
      });

      await query(
        `INSERT INTO outreach_messages (lead_id, sequence_id, channel, step, subject, body, status, spam_score, language, variant, external_id, sent_at, block_reason)
         VALUES ($1, $2, 'email', $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $6 IN ('sent','simulated') THEN NOW() ELSE NULL END, $11)`,
        [lead.id, sequence.id, nextStepNum, subject, fullBody, sendRes.status, spam.score, lead.language || 'en', picked.variant, sendRes.messageId || '', sendRes.error || '']
      );

      if (sendRes.status === 'sent' || sendRes.status === 'simulated') {
        await query(
          `INSERT INTO variant_stats (variant, sent, replies) VALUES ($1, 1, 0)
           ON CONFLICT (variant) DO UPDATE SET sent = variant_stats.sent + 1, updated_at = NOW()`,
          [picked.variant]
        );
        const upcomingStep = steps.find((s) => Number(s.step) === nextStepNum + 1);
        const delayDays = upcomingStep ? Number(upcomingStep.delayDays) - Number(stepDef.delayDays) : 30;
        await query(
          `UPDATE leads SET stage = 'contacted', last_contact_at = NOW(), next_action_at = NOW() + ($2 || ' days')::interval, updated_at = NOW() WHERE id = $1`,
          [lead.id, String(Math.max(1, delayDays))]
        );
        if (sendRes.status === 'sent') sent += 1;
        else simulated += 1;
      }
    }

    // Channel 2: WhatsApp ONLY if explicit opt-in consent_whatsapp === true
    if (lead.phone && lead.consent_whatsapp && nextStepNum === 1) {
      const waGate = canOutreachLead(lead, settings, 'whatsapp');
      if (waGate.allowed) {
        const waBody = `Hello ${lead.name || lead.company}, thank you for opting in! Here is your real estate automation audit summary for ${lead.company}. Reply anytime in your preferred language.`;
        const waRes = await sendWhatsAppMessage({ toPhone: lead.phone, body: waBody, dryRun });
        await query(
          `INSERT INTO outreach_messages (lead_id, sequence_id, channel, step, subject, body, status, language, variant, external_id, sent_at)
           VALUES ($1, $2, 'whatsapp', 1, 'Opt-in WhatsApp', $3, $4, $5, 'WA', $6, NOW())`,
          [lead.id, sequence.id, waBody, waRes.status, lead.language || 'en', waRes.externalId || '']
        );
        whatsappSent += 1;
      }
    }
  }

  return {
    summary: `Enrolled ${enrolled} leads; emails ${dryRun ? `${simulated} simulated (dry-run)` : `${sent} sent`}, ${blocked} blocked, ${linkedinTasksCreated} LinkedIn tasks queued.`,
    output: { mode: settings.mode, warmup, enrolled, sent, simulated, blocked, whatsappSent, linkedinTasksCreated }
  };
}
