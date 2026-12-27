import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { loadEnv } from '../config/env.js';
import { hmacSha256Hex, timingSafeEqualStr } from '../lib/security.js';
import { incrementUsage } from './budget.js';

let smtpTransporter = null;

function getTransporter() {
  const env = loadEnv();
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return null;
  if (!smtpTransporter) {
    smtpTransporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: String(env.SMTP_SECURE) !== 'false',
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
    });
  }
  return smtpTransporter;
}

export async function sendEmail({ to, subject, text, fromName, fromEmail, unsubscribeUrl, dryRun = true }) {
  if (dryRun) {
    return { status: 'simulated', messageId: `sim-${Date.now()}` };
  }
  const transporter = getTransporter();
  if (!transporter) {
    return { status: 'failed', error: 'SMTP is not configured' };
  }
  const env = loadEnv();
  const senderAddr = fromEmail || env.SMTP_FROM_EMAIL || env.SMTP_USER;
  const senderLabel = fromName || env.SMTP_FROM_NAME || 'Real Estate Automation Studio';

  const headers = unsubscribeUrl
    ? { 'List-Unsubscribe': `<${unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }
    : {};

  const info = await transporter.sendMail({
    from: `"${senderLabel.replace(/"/g, '')}" <${senderAddr}>`,
    to,
    subject,
    text,
    headers
  });
  await incrementUsage('emails_sent', 1);
  return { status: 'sent', messageId: info.messageId || '' };
}

export async function fetchUnreadImapReplies({ limit = 20 } = {}) {
  const env = loadEnv();
  if (!env.IMAP_HOST || !env.IMAP_USER || !env.IMAP_PASS) {
    return { configured: false, replies: [] };
  }
  const client = new ImapFlow({
    host: env.IMAP_HOST,
    port: env.IMAP_PORT,
    secure: true,
    auth: { user: env.IMAP_USER, pass: env.IMAP_PASS },
    logger: false
  });
  const replies = [];
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    try {
      const uids = await client.search({ seen: false });
      for (const uid of uids.slice(-limit)) {
        const msg = await client.fetchOne(uid, { source: true });
        if (!msg?.source) continue;
        const parsed = await simpleParser(msg.source);
        const fromEmail = parsed.from?.value?.[0]?.address?.toLowerCase() || '';
        const text = (parsed.text || '').trim();
        if (fromEmail && text) {
          replies.push({
            uid,
            fromEmail,
            fromName: parsed.from?.value?.[0]?.name || '',
            subject: parsed.subject || '',
            text: text.slice(0, 4000)
          });
        }
        await client.messageFlagsAdd(uid, ['\\Seen']);
      }
    } finally {
      lock.release();
    }
    await client.logout();
    return { configured: true, replies };
  } catch (err) {
    return { configured: true, replies, error: err.message };
  }
}

export async function sendWhatsAppMessage({ toPhone, body, dryRun = true }) {
  if (dryRun) {
    return { status: 'simulated', externalId: `wa-sim-${Date.now()}` };
  }
  const env = loadEnv();
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) {
    return { status: 'failed', error: 'WhatsApp Cloud API not configured' };
  }
  const cleanPhone = String(toPhone || '').replace(/[^\d]/g, '');
  const res = await fetch(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.WHATSAPP_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      to: cleanPhone,
      type: 'text',
      text: { body: body.slice(0, 4000) }
    }),
    signal: AbortSignal.timeout(12000)
  });
  if (!res.ok) {
    return { status: 'failed', error: `WhatsApp HTTP ${res.status}` };
  }
  const data = await res.json();
  return { status: 'sent', externalId: data?.messages?.[0]?.id || '' };
}

export async function notifyOwnerTelegram(text) {
  const env = loadEnv();
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return { sent: false };
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: String(text).slice(0, 3900) }),
      signal: AbortSignal.timeout(8000)
    });
    return { sent: res.ok };
  } catch {
    return { sent: false };
  }
}

export async function createPaymentLink({ dealId, amount, currency, customerName, customerEmail, description, dryRun = true }) {
  const env = loadEnv();
  if (dryRun) {
    return {
      provider: currency === 'INR' ? 'razorpay' : 'stripe',
      url: `${env.APP_BASE_URL}/contract/payment-preview?deal=${dealId}`,
      reference: `sim_pay_${dealId.slice(0, 8)}`
    };
  }

  // Prefer Razorpay for INR (and global cards if configured)
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    const auth = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: Math.round(Number(amount) * 100),
        currency: currency.toUpperCase(),
        description: description.slice(0, 200),
        reference_id: dealId,
        customer: { name: customerName || 'Client', email: customerEmail || undefined },
        notes: { deal_id: dealId }
      }),
      signal: AbortSignal.timeout(12000)
    });
    if (res.ok) {
      const data = await res.json();
      return { provider: 'razorpay', url: data.short_url, reference: data.id };
    }
  }

  // Fallback to Stripe Checkout Session if configured
  if (env.STRIPE_SECRET_KEY) {
    const params = new URLSearchParams({
      mode: 'payment',
      'line_items[0][price_data][currency]': currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(Math.round(Number(amount) * 100)),
      'line_items[0][price_data][product_data][name]': description.slice(0, 120),
      'line_items[0][quantity]': '1',
      'metadata[deal_id]': dealId,
      success_url: `${env.APP_BASE_URL}/?paid=1`,
      cancel_url: `${env.APP_BASE_URL}/?paid=0`
    });
    if (customerEmail) params.set('customer_email', customerEmail);
    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
      signal: AbortSignal.timeout(12000)
    });
    if (res.ok) {
      const data = await res.json();
      return { provider: 'stripe', url: data.url, reference: data.id };
    }
  }

  return {
    provider: 'bank_verified',
    url: `${env.APP_BASE_URL}/contract/payment-preview?deal=${dealId}`,
    reference: `pending_gateway_${dealId.slice(0, 8)}`
  };
}

export function verifyRazorpaySignature(rawBody, signature, secret) {
  if (!secret || !signature) return false;
  const expected = hmacSha256Hex(secret, rawBody);
  return timingSafeEqualStr(expected, signature);
}

export function verifyStripeSignature(rawBody, sigHeader, secret) {
  if (!secret || !sigHeader) return false;
  const parts = Object.fromEntries(
    String(sigHeader).split(',').map((kv) => kv.split('='))
  );
  if (!parts.t || !parts.v1) return false;
  const signedPayload = `${parts.t}.${rawBody}`;
  const expected = hmacSha256Hex(secret, signedPayload);
  return timingSafeEqualStr(expected, parts.v1);
}

export function verifyWhatsAppSignature(rawBody, sigHeader, appSecret) {
  if (!appSecret || !sigHeader || !sigHeader.startsWith('sha256=')) return false;
  const expected = hmacSha256Hex(appSecret, rawBody);
  return timingSafeEqualStr(expected, sigHeader.slice(7));
}
