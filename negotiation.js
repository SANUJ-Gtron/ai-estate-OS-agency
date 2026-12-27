import { query } from '../db/pool.js';
import { detectLanguage, LANGUAGE_LABELS, generateWithRouter } from '../services/llm.js';
import { calculateQuote, getPricingState } from '../services/pricing.js';
import { getSettingsRow, addOptOut } from '../services/compliance.js';
import { fetchUnreadImapReplies, sendEmail, notifyOwnerTelegram } from '../services/channels.js';
import { initiateAutonomousClosing } from './closing.js';

export function classifyIntent(text) {
  const s = String(text || '').toLowerCase();
  if (/\b(unsubscribe|opt[- ]?out|stop emailing|remove me|do not contact|spam|stop messaging)\b/i.test(s)) {
    return 'opt_out';
  }
  if (/\b(lawyer|legal|lawsuit|sue|gdpr complaint|regulator|nda redline|indemnity clause)\b/i.test(s)) {
    return 'legal_flag';
  }
  if (/\b(let'?s proceed|send contract|send agreement|ready to buy|ready to start|sign me up|accept|deal|book it|go ahead|yes send link|pay now|haan kar dete|theek hai bhejo|sí acepto|نعم موافق|oui d'accord)\b/i.test(s)) {
    return 'accept';
  }
  if (/\b(too expensive|discount|cheaper|lower price|budget|cost|price|pricing|how much|kitna|paisa|kam karo|descuento|precio|prix|remise|سعر|خصم|preis|rabatt)\b/i.test(s)) {
    return 'price_negotiation';
  }
  if (/\b(burned|scam|another agency|bad experience|not sure|proof|case study|roi|guarantee|already have crm|busy|later)\b/i.test(s)) {
    return 'objection';
  }
  if (/\b(not interested|no thanks|pass|no need)\b/i.test(s)) {
    return 'not_interested';
  }
  return 'interested';
}

function extractRequestedDiscountPct(text, listPrice) {
  const pctMatch = String(text || '').match(/(\d{1,2})\s*%/);
  if (pctMatch) return Number(pctMatch[1]);
  const numMatch = String(text || '').match(/(?:for|at|budget|max|pay|offer)\s*(?:₹|rs\.?|inr|\$|usd|£|€|aed)?\s*([\d,]{3,8})/i);
  if (numMatch && listPrice > 0) {
    const target = Number(numMatch[1].replace(/,/g, ''));
    if (target > 0 && target < listPrice) {
      return Number((((listPrice - target) / listPrice) * 100).toFixed(1));
    }
  }
  return null;
}

const LOCALIZED_TEMPLATES = {
  hi: {
    disclosure: '[AI सहायक सूचना]',
    accept: (price) => `शानदार! ${price} पर शर्तों की पुष्टि हो गई है। मैं अभी आपका डिजिटल सर्विस एग्रीमेंट और सुरक्षित पेमेंट लिंक भेज रहा हूँ। दोनों सत्यापित होते ही आपका रियल एस्टेट ऑटोमेशन सूट तुरंत डिलीवर हो जाएगा।`,
    offer: (price, floor, list) => `आपके संदेश के लिए धन्यवाद। हमारे रियल एस्टेट ऑटोमेशन सूट की मानक कीमत ${list} है (एक बार का भुगतान, कोई मासिक SaaS शुल्क नहीं)। तेज़ शुरुआत के लिए मैं ${price} की विशेष कीमत दे सकता हूँ — यह हमारी स्वीकृत सीमा (${floor} न्यूनतम) के भीतर है। क्या मैं एग्रीमेंट और पेमेंट लिंक भेज दूँ?`,
    refuseFloor: (floor) => `मैं आपके बजट को समझता हूँ, लेकिन मैं ${floor} के न्यूनतम फ्लोर प्राइस से नीचे नहीं जा सकता। मैंने आपके अनुरोध को समीक्षा के लिए हमारे संस्थापक (Founder) को भेज दिया है।`,
    interested: (price) => `नमस्ते! हमारा टर्नकी रियल एस्टेट ऑटोमेशन सूट 60 सेकंड में पोर्टल लीड्स को रूट करता है, CRM सिंक करता है, और व्हाट्सएप/ईमेल फॉलो-अप ऑटोमेट करता है। आपके मार्केट के लिए कीमत ${price} है। क्या आप इसे अपनी टीम के लिए शुरू करना चाहेंगे?`,
    objection: (price) => `मैं आपकी चिंता समझता हूँ। हमारी टेम्पलेट्स सीधे आपके अपने सिस्टम में इंस्टॉल होती हैं — पूरा नियंत्रण आपके पास रहता है और 1-2 अतिरिक्त प्रॉपर्टी डील्स से ही ${price} की पूरी लागत निकल आती है। क्या मैं कॉन्ट्रैक्ट और ऑनबोर्डिंग चेकलिस्ट भेज दूँ?`
  },
  es: {
    disclosure: '[Asistente de IA]',
    accept: (price) => `¡Excelente! Condiciones confirmadas por ${price}. Le envío ahora mismo el acuerdo digital y el enlace de pago seguro. Una vez firmado y verificado el pago, recibirá las plantillas y el onboarding automáticamente.`,
    offer: (price, floor, list) => `Gracias por su mensaje. La tarifa estándar de nuestra suite de automatización inmobiliaria es ${list} (pago único). Puedo ofrecerle ${price} para comenzar esta semana (nuestro mínimo autorizado es ${floor}). ¿Le envío el contrato y el enlace de pago?`,
    refuseFloor: (floor) => `Entiendo su presupuesto, pero no puedo bajar de nuestro precio mínimo autorizado de ${floor}. He escalado su solicitud a nuestro fundador para revisión.`,
    interested: (price) => `¡Hola! Nuestra suite lista para usar automatiza la asignación de leads, sincronización CRM y seguimiento por WhatsApp/correo en menos de 60 segundos. El precio para su mercado es ${price} (pago único). ¿Desea recibir el contrato para comenzar?`,
    objection: (price) => `Comprendo perfectamente. A diferencia de agencias con cuotas mensuales, las plantillas se instalan directamente en su cuenta; con 1 o 2 ventas recuperadas se cubre la inversión de ${price}. ¿Le envío el acuerdo para empezar?`
  },
  fr: {
    disclosure: '[Assistant IA]',
    accept: (price) => `Parfait ! Conditions confirmées à ${price}. J'envoie immédiatement votre contrat numérique et le lien de paiement sécurisé. Dès signature et paiement vérifié, l'onboarding démarre automatiquement.`,
    offer: (price, floor, list) => `Merci pour votre retour. Le tarif standard est de ${list} (paiement unique). Je peux proposer ${price} pour un démarrage rapide (plancher strict : ${floor}). Souhaitez-vous recevoir le contrat et le lien de paiement ?`,
    refuseFloor: (floor) => `Je comprends votre contrainte budgétaire, mais je ne peux pas descendre sous notre plancher autorisé de ${floor}. J'ai transmis votre demande au fondateur.`,
    interested: (price) => `Bonjour ! Notre suite d'automatisation immobilière qualifie les prospects, synchronise votre CRM et relance vos clients en moins de 60 secondes. Tarif unique pour votre marché : ${price}. Souhaitez-vous démarrer ?`,
    objection: (price) => `Je comprends votre prudence. Nos workflows s'installent directement chez vous sans abonnement mensuel ; une seule transaction supplémentaire rentabilise ${price}. Puis-je vous envoyer le contrat ?`
  },
  ar: {
    disclosure: '[مساعد ذكاء اصطناعي]',
    accept: (price) => `ممتاز! تم تأكيد الشروط بسعر ${price}. سأرسل لك الآن عقد الخدمة الرقمي ورابط الدفع الآمن، وبمجرد التوقيع وتأكيد الدفع سيبدأ التسليم تلقائياً.`,
    offer: (price, floor, list) => `شكراً لتواصلك. السعر القياسي لحزمة أتمتة العقارات هو ${list} (دفعة واحدة). يمكنني تقديم عرض خاص بسعر ${price} ضمن الحد الأدنى المعتمد (${floor}). هل أرسل لك العقد ورابط الدفع؟`,
    refuseFloor: (floor) => `أتفهم ميزانيتك، لكن لا يمكنني النزول عن الحد الأدنى المعتمد وهو ${floor}. قمت بتحويل طلبك للمؤسس للمراجعة.`,
    interested: (price) => `مرحباً! حزمة أتمتة العقارات الجاهزة لدينا توجّه استفسارات العملاء وتزامن الـ CRM وتتابع بالواتساب والبريد خلال 60 ثانية. السعر لسوقك هو ${price} دفعة واحدة. هل نبدأ اليوم؟`,
    objection: (price) => `أتفهم ذلك تماماً. يتم تثبيت الأنظمة مباشرة لديك بدون اشتراكات شهرية متكررة، وصفقة عقارية واحدة تغطي قيمة ${price}. هل أرسل لك العقد ورابط البدء؟`
  },
  en: {
    disclosure: '[AI Sales Assistant]',
    accept: (price) => `Confirmed at ${price}. I am sending your click-to-accept service agreement and secure payment link right now. As soon as both signature and verified payment clear, your real estate automation workflow suite and onboarding pack unlock automatically.`,
    offer: (price, floor, list) => `Thanks for reaching out. Our turnkey real estate automation suite is ${list} (one-time license, no recurring SaaS lock-in). To help you deploy this week, I can authorize ${price} — strictly within our floor of ${floor}. Shall I send over the agreement and payment link?`,
    refuseFloor: (floor) => `I appreciate the candid budget feedback, but our hard price floor for your market is ${floor} and I cannot discount below it. I have flagged your request for our founder to review as an exception.`,
    interested: (price) => `Thanks for the reply! Our turnkey real estate workflow suite automates portal lead routing, CRM deduplication/sync, and multilingual WhatsApp/email follow-up in under 60 seconds. One-time deployment for your market is ${price}. Would you like me to send the agreement and payment link?`,
    objection: (price) => `Totally fair question. Unlike retainers that lock you into monthly fees, you own the deployed workflows outright. Agencies typically recover 30%+ of slow-response portal leads — a single extra closed commission pays back ${price} multiple times over. Want me to send the agreement and rollout timeline?`
  }
};

function fmtPrice(currency, amount) {
  return `${currency} ${Number(amount).toLocaleString('en-US')}`;
}

export async function simulateNegotiation({ message, country = 'IN', currentRound = 1 }) {
  const lang = detectLanguage(message);
  const intent = classifyIntent(message);
  const pricingState = await getPricingState();
  const baseQuote = await calculateQuote(country, 0);
  const maxCap = pricingState.config.maxDiscountPct;
  const tpl = LOCALIZED_TEMPLATES[lang] || LOCALIZED_TEMPLATES.en;

  let action = 'reply';
  let offered = baseQuote.listPrice;
  let fallback = '';

  if (intent === 'opt_out') {
    action = 'opt_out';
    fallback = 'Understood — we have immediately removed your contact details from all outreach lists.';
  } else if (intent === 'legal_flag') {
    action = 'escalate_legal';
    fallback = 'Thank you for raising this. I have paused automated negotiation and escalated your message to our founder for direct review.';
  } else if (intent === 'accept') {
    action = 'close_deal';
    const appliedDisc = currentRound > 1 ? Math.min(maxCap, Math.round(maxCap / 2)) : 0;
    const acceptedQuote = await calculateQuote(country, appliedDisc);
    offered = Math.max(acceptedQuote.floorPrice, acceptedQuote.requestedPrice);
    fallback = tpl.accept(fmtPrice(baseQuote.currency, offered));
  } else if (intent === 'price_negotiation') {
    const reqDisc = extractRequestedDiscountPct(message, baseQuote.listPrice);
    if (reqDisc != null && reqDisc > maxCap) {
      action = 'escalate_below_floor';
      offered = baseQuote.floorPrice;
      fallback = tpl.refuseFloor(fmtPrice(baseQuote.currency, baseQuote.floorPrice));
    } else {
      // Ladder: round 1 -> 5%, round 2 -> up to maxCap
      const stepDisc = reqDisc != null ? Math.min(maxCap, reqDisc) : Math.min(maxCap, currentRound === 1 ? Math.min(5, maxCap) : maxCap);
      const stepQuote = await calculateQuote(country, stepDisc);
      offered = Math.max(stepQuote.floorPrice, stepQuote.requestedPrice);
      action = 'counter_offer';
      fallback = tpl.offer(
        fmtPrice(baseQuote.currency, offered),
        fmtPrice(baseQuote.currency, baseQuote.floorPrice),
        fmtPrice(baseQuote.currency, baseQuote.listPrice)
      );
    }
  } else if (intent === 'objection') {
    action = 'handle_objection';
    fallback = tpl.objection(fmtPrice(baseQuote.currency, baseQuote.listPrice));
  } else if (intent === 'not_interested') {
    action = 'close_lost';
    fallback = 'Thank you for letting us know. I have closed your file and will not follow up further.';
  } else {
    action = 'qualify_and_pitch';
    fallback = tpl.interested(fmtPrice(baseQuote.currency, baseQuote.listPrice));
  }

  // Optionally polish with free-tier LLM router (strictly enforcing floor & same language)
  let reply = fallback;
  if (!['opt_out', 'legal_flag', 'escalate_below_floor', 'close_lost'].includes(action)) {
    const langName = LANGUAGE_LABELS[lang] || 'English';
    const llmRes = await generateWithRouter({
      systemPrompt: `You are an experienced B2B real estate automation sales specialist. Reply ONLY in ${langName}. Be concise (3–4 sentences max), professional, and human. You MUST quote ${fmtPrice(baseQuote.currency, offered)} and NEVER offer below ${fmtPrice(baseQuote.currency, baseQuote.floorPrice)}. Include a brief transparent AI disclosure.`,
      userPrompt: `Prospect message (${langName}): "${message}"\nIntent: ${intent}\nDraft key facts: ${fallback}`,
      fallbackText: `${tpl.disclosure} ${fallback}`
    });
    reply = llmRes.text;
  } else {
    reply = `${tpl.disclosure} ${fallback}`;
  }

  return {
    language: lang,
    intent,
    reply,
    offer: ['opt_out', 'not_interested'].includes(intent)
      ? null
      : {
          currency: baseQuote.currency,
          listPrice: baseQuote.listPrice,
          floorPrice: baseQuote.floorPrice,
          offered
        },
    action
  };
}

export async function processInboundMessage({ leadId = null, publicSessionId = null, channel = 'email', body, senderEmail = '', senderName = '' }) {
  const settings = await getSettingsRow();
  let lead = null;
  if (leadId) {
    const { rows } = await query(`SELECT * FROM leads WHERE id = $1`, [leadId]);
    lead = rows[0] || null;
  } else if (senderEmail) {
    const { rows } = await query(`SELECT * FROM leads WHERE LOWER(email) = LOWER($1) LIMIT 1`, [senderEmail]);
    lead = rows[0] || null;
  }

  // Find or create conversation
  let conv = null;
  if (publicSessionId) {
    const { rows } = await query(`SELECT * FROM conversations WHERE public_session_id = $1`, [publicSessionId]);
    conv = rows[0] || null;
  } else if (lead) {
    const { rows } = await query(`SELECT * FROM conversations WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 1`, [lead.id]);
    conv = rows[0] || null;
  }

  const detectedLang = detectLanguage(body);
  if (!conv) {
    const { rows } = await query(
      `INSERT INTO conversations (lead_id, public_session_id, channel, language, status, last_message_at, last_message_preview)
       VALUES ($1, $2, $3, $4, 'open', NOW(), $5)
       RETURNING *`,
      [lead?.id || null, publicSessionId || null, channel, detectedLang, body.slice(0, 140)]
    );
    conv = rows[0];
  }

  // Load existing negotiation round
  const { rows: negRows } = await query(`SELECT * FROM negotiations WHERE conversation_id = $1`, [conv.id]);
  const existingNeg = negRows[0] || null;
  const round = existingNeg ? Number(existingNeg.round) + 1 : 1;

  const country = lead?.country || 'IN';
  const sim = await simulateNegotiation({ message: body, country, currentRound: round });

  // Store inbound message
  await query(
    `INSERT INTO messages (conversation_id, direction, body, language, intent, status)
     VALUES ($1, 'in', $2, $3, $4, 'received')`,
    [conv.id, body, sim.language, sim.intent]
  );

  // Update variant reply stat if lead had a previous email outreach
  if (lead) {
    const { rows: lastOut } = await query(
      `SELECT variant FROM outreach_messages WHERE lead_id = $1 AND channel = 'email' ORDER BY created_at DESC LIMIT 1`,
      [lead.id]
    );
    if (lastOut[0]?.variant && !existingNeg) {
      await query(
        `UPDATE variant_stats SET replies = replies + 1, updated_at = NOW() WHERE variant = $1`,
        [lastOut[0].variant]
      );
    }
  }

  // Handle compliance / exception actions
  if (sim.action === 'opt_out') {
    await addOptOut({ email: lead?.email || senderEmail, phone: lead?.phone || '', reason: 'reply_opt_out', source: channel });
    await query(`UPDATE conversations SET status = 'closed', language = $2, last_message_at = NOW(), last_message_preview = $3 WHERE id = $1`, [conv.id, sim.language, sim.reply.slice(0, 140)]);
  } else if (sim.action === 'escalate_below_floor' || sim.action === 'escalate_legal') {
    const excType = sim.action === 'escalate_below_floor' ? 'below_floor' : 'legal_flag';
    await query(
      `INSERT INTO exceptions (type, severity, lead_id, title, detail)
       VALUES ($1, 'high', $2, $3, $4::jsonb)`,
      [
        excType,
        lead?.id || null,
        excType === 'below_floor' ? `Below-floor discount requested (${lead?.company || senderEmail || 'Prospect'})` : `Legal/compliance flag (${lead?.company || senderEmail || 'Prospect'})`,
        JSON.stringify({ message: body, language: sim.language, floor: sim.offer?.floorPrice, currency: sim.offer?.currency })
      ]
    );
    if (lead) await query(`UPDATE leads SET stage = 'exception', updated_at = NOW() WHERE id = $1`, [lead.id]);
    await query(`UPDATE conversations SET status = 'escalated', language = $2, last_message_at = NOW(), last_message_preview = $3 WHERE id = $1`, [conv.id, sim.language, sim.reply.slice(0, 140)]);
    await notifyOwnerTelegram(`Exception (${excType}): ${lead?.company || senderEmail || 'Web chat'} — "${body.slice(0, 160)}"`);
  } else {
    // Upsert negotiation record
    if (sim.offer) {
      const discPct = sim.offer.listPrice > 0 ? Number((((sim.offer.listPrice - sim.offer.offered) / sim.offer.listPrice) * 100).toFixed(2)) : 0;
      await query(
        `INSERT INTO negotiations (conversation_id, lead_id, country, currency, list_price, floor_price, current_offer, discount_pct, round, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (conversation_id)
         DO UPDATE SET current_offer = EXCLUDED.current_offer, discount_pct = EXCLUDED.discount_pct, round = EXCLUDED.round, status = EXCLUDED.status, updated_at = NOW()`,
        [conv.id, lead?.id || null, country, sim.offer.currency, sim.offer.listPrice, sim.offer.floorPrice, sim.offer.offered, discPct, round, sim.action === 'close_deal' ? 'accepted' : 'active']
      );
    }
    if (lead) {
      const nextStage = sim.action === 'close_deal' ? 'negotiating' : sim.action === 'close_lost' ? 'disqualified' : 'negotiating';
      await query(`UPDATE leads SET stage = $2, language = $3, updated_at = NOW() WHERE id = $1`, [lead.id, nextStage, sim.language]);
    }
    await query(`UPDATE conversations SET status = $2, language = $3, last_message_at = NOW(), last_message_preview = $4 WHERE id = $1`, [conv.id, sim.action === 'close_lost' ? 'closed' : 'negotiating', sim.language, sim.reply.slice(0, 140)]);
  }

  // Send direct autonomous reply (no draft holding!)
  let outStatus = 'sent';
  if (channel === 'email' && (lead?.email || senderEmail) && settings.auto_reply) {
    const res = await sendEmail({
      to: lead?.email || senderEmail,
      subject: `Re: ${lead?.company || 'Real Estate Automation Suite'}`,
      text: sim.reply,
      fromName: settings.sender_name,
      fromEmail: settings.sender_email,
      dryRun: settings.mode !== 'live'
    });
    outStatus = res.status;
  }

  await query(
    `INSERT INTO messages (conversation_id, direction, body, language, intent, status)
     VALUES ($1, 'out', $2, $3, $4, $5)`,
    [conv.id, sim.reply, sim.language, sim.action, outStatus]
  );

  // Autonomous handoff to Closing Agent when prospect accepts terms within floor
  let deal = null;
  if (sim.action === 'close_deal' && lead && sim.offer) {
    deal = await initiateAutonomousClosing({
      lead,
      country,
      currency: sim.offer.currency,
      amount: sim.offer.offered
    });
  }

  return { conversationId: conv.id, ...sim, dealId: deal?.id || null };
}

export async function negotiationAgent() {
  const imap = await fetchUnreadImapReplies({ limit: 20 });
  let processed = 0;
  let closedHandOffs = 0;

  for (const r of imap.replies) {
    const res = await processInboundMessage({
      channel: 'email',
      body: r.text,
      senderEmail: r.fromEmail,
      senderName: r.fromName
    });
    processed += 1;
    if (res.dealId) closedHandOffs += 1;
  }

  return {
    summary: imap.configured
      ? `Processed ${processed} unread inbound email replies (${closedHandOffs} handed to Closing Agent).`
      : 'IMAP not configured; live web chat, WhatsApp webhook, and simulator remain active.',
    output: { imapConfigured: imap.configured, processed, closedHandOffs, error: imap.error || null }
  };
}
