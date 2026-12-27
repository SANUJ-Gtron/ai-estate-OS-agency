import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  APP_BASE_URL: z.string().url().default('http://localhost:4000'),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SESSION_SECRET: z.string().min(16, 'SESSION_SECRET must be at least 16 characters'),
  CRON_SECRET: z.string().min(16, 'CRON_SECRET must be at least 16 characters'),
  UNSUBSCRIBE_SECRET: z.string().min(16).optional(),
  BUDGET_CAP_INR: z.coerce.number().int().min(1).max(1000).default(1000),

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.0-flash'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().default('meta-llama/llama-3.3-70b-instruct:free'),
  LLM_DAILY_CALL_CAP: z.coerce.number().int().min(1).max(5000).default(250),

  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_SECURE: z.string().optional().default('true'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM_NAME: z.string().optional().default('Real Estate Automation Studio'),
  SMTP_FROM_EMAIL: z.string().optional().default(''),

  IMAP_HOST: z.string().optional().default(''),
  IMAP_PORT: z.coerce.number().int().default(993),
  IMAP_USER: z.string().optional().default(''),
  IMAP_PASS: z.string().optional().default(''),

  WHATSAPP_TOKEN: z.string().optional().default(''),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(''),
  WHATSAPP_APP_SECRET: z.string().optional().default(''),
  WHATSAPP_VERIFY_TOKEN: z.string().optional().default(''),

  RAZORPAY_KEY_ID: z.string().optional().default(''),
  RAZORPAY_KEY_SECRET: z.string().optional().default(''),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(''),

  STRIPE_SECRET_KEY: z.string().optional().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().optional().default(''),

  PAYPAL_CLIENT_ID: z.string().optional().default(''),
  PAYPAL_CLIENT_SECRET: z.string().optional().default(''),
  PAYPAL_WEBHOOK_ID: z.string().optional().default(''),
  PAYPAL_ENV: z.enum(['sandbox', 'live']).default('sandbox'),

  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  TELEGRAM_CHAT_ID: z.string().optional().default('')
});

let cached = null;

export function loadEnv(overrides = null) {
  if (cached && !overrides) return cached;
  const raw = { ...process.env, ...(overrides || {}) };

  // In development/test, synthesize safe ephemeral secrets if omitted so local checks work;
  // in production, require explicit secrets.
  if ((raw.NODE_ENV || 'development') !== 'production') {
    if (!raw.SESSION_SECRET) raw.SESSION_SECRET = 'dev-only-session-secret-change-in-prod';
    if (!raw.CRON_SECRET) raw.CRON_SECRET = 'dev-only-cron-secret-change-in-prod';
  }
  if (!raw.UNSUBSCRIBE_SECRET) raw.UNSUBSCRIBE_SECRET = raw.SESSION_SECRET;

  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  if (!overrides) cached = parsed.data;
  return parsed.data;
}

export function resetEnvCache() {
  cached = null;
}

export function getIntegrationStatus(env) {
  return [
    {
      key: 'database',
      label: 'PostgreSQL / Supabase',
      configured: Boolean(env.DATABASE_URL),
      detail: env.DATABASE_URL ? 'Connected via DATABASE_URL' : 'Missing DATABASE_URL'
    },
    {
      key: 'llm',
      label: 'Free-Tier LLM Router',
      configured: Boolean(env.GEMINI_API_KEY || env.GROQ_API_KEY || env.OPENROUTER_API_KEY),
      detail: [
        env.GEMINI_API_KEY ? 'Gemini' : null,
        env.GROQ_API_KEY ? 'Groq' : null,
        env.OPENROUTER_API_KEY ? 'OpenRouter' : null
      ].filter(Boolean).join(', ') || 'Deterministic template fallback (0 API keys)'
    },
    {
      key: 'smtp',
      label: 'Outbound Email (SMTP)',
      configured: Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
      detail: env.SMTP_HOST ? `${env.SMTP_HOST}:${env.SMTP_PORT}` : 'Not configured'
    },
    {
      key: 'imap',
      label: 'Inbound Replies (IMAP)',
      configured: Boolean(env.IMAP_HOST && env.IMAP_USER && env.IMAP_PASS),
      detail: env.IMAP_HOST ? `${env.IMAP_HOST}:${env.IMAP_PORT}` : 'Not configured'
    },
    {
      key: 'whatsapp',
      label: 'WhatsApp Cloud API (Opt-In Only)',
      configured: Boolean(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID),
      detail: env.WHATSAPP_PHONE_NUMBER_ID ? `Phone ID ${env.WHATSAPP_PHONE_NUMBER_ID}` : 'Optional — not configured'
    },
    {
      key: 'razorpay',
      label: 'Razorpay (INR / UPI / Cards)',
      configured: Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET),
      detail: env.RAZORPAY_WEBHOOK_SECRET ? 'API + HMAC webhook ready' : 'Not configured'
    },
    {
      key: 'stripe',
      label: 'Stripe (Global Cards)',
      configured: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET),
      detail: env.STRIPE_WEBHOOK_SECRET ? 'API + webhook secret ready' : 'Optional — not configured'
    },
    {
      key: 'paypal',
      label: 'PayPal (Global)',
      configured: Boolean(env.PAYPAL_CLIENT_ID && env.PAYPAL_CLIENT_SECRET && env.PAYPAL_WEBHOOK_ID),
      detail: env.PAYPAL_WEBHOOK_ID ? `Mode: ${env.PAYPAL_ENV}` : 'Optional — not configured'
    },
    {
      key: 'telegram',
      label: 'Telegram Exception Alerts (₹0)',
      configured: Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID),
      detail: env.TELEGRAM_CHAT_ID ? 'Alert bot configured' : 'Optional — not configured'
    }
  ];
}
