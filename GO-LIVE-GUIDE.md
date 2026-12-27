# ₹1,000-or-Less Go-Live Setup Guide (Real Estate Acquisition OS v4)

This guide takes you from zero to a live, autonomous global client acquisition system while keeping total upfront setup cost **strictly under ₹1,000**.

---

## 1. Exact Budget Breakdown (Target: ~₹700–₹750, Cap: ₹1,000)

| Item | Provider | Estimated Cost (INR) | Why Needed |
|---|---|---|---|
| Dedicated outreach domain (`.in`, 1 yr) | Cloudflare / Porkbun / Namecheap | ₹550 – ₹650 | Protects your personal domain & enables SPF/DKIM/DMARC |
| Custom domain mailbox (SMTP + IMAP) | Zoho Mail Lite (1–2 months) | ₹69 – ₹150 | Zoho Free has **no SMTP/IMAP**; Lite (~₹59–75/user/mo + GST) gives full SMTP + IMAP |
| Frontend + Serverless API Hosting | Vercel Hobby Tier | ₹0 | Serves React UI + `/api/*` Express backend |
| PostgreSQL + RLS Database | Supabase Free Tier | ₹0 | 500 MB Postgres with Row Level Security enabled on all 24 tables |
| AI LLM Brain | Gemini Free Tier + Groq Free Tier + OpenRouter `:free` | ₹0 | Automatic fallback router + Postgres response cache |
| Hourly Autonomous Scheduler | GitHub Actions | ₹0 | Triggers `/api/cron/tick` every hour via `CRON_SECRET` |
| Global Lead Discovery | OpenStreetMap Overpass API | ₹0 | Free live discovery of real estate agencies globally |
| E-Signature & Contracts | Built-in Click-to-Accept SHA-256 E-Sign | ₹0 | Timestamped IP + document hash audit trail (no DocuSign fees) |
| Payment Links & Webhooks | Razorpay (INR/UPI) + Stripe/PayPal (Optional) | ₹0 upfront | Transaction fee only when a client pays you |
| Owner Exception Alerts | Telegram Bot API | ₹0 | Instant alerts for below-floor requests & Closed-Won deals |

> **Total upfront spend: ~₹620–₹800** (verify live registrar & Zoho Mail Lite pricing at checkout; log every rupee in the **Budget Guard** tab).

---

## 2. Step-by-Step Deployment (30 Minutes)

### Step 1: Create Your Free Supabase Postgres Database
1. Create a free project at `supabase.com` (choose Mumbai `ap-south-1` for lowest latency from India).
2. Open **SQL Editor**, paste the entire contents of `supabase/schema.sql`, and click **Run**.
   - This creates all 24 tables, seeds the 20-country PPP pricing matrix (anchored at ₹60,000), and enables **Row Level Security (RLS)** on every table (deny-all to public PostgREST).
3. Copy your **Session Pooler** connection string (`postgres://...`) from **Settings → Database**.

### Step 2: Buy Your Domain & Configure DNS (SPF, DKIM, DMARC)
1. Register a clean `.in` domain (e.g. `yourstudio-auto.in`).
2. Sign up for **Zoho Mail Lite** (₹59–75/mo) and link your domain.
3. Add these three DNS TXT records before sending a single cold email:
   - **SPF:** `v=spf1 include:zoho.in ~all` (or `include:zoho.com` per Zoho console)
   - **DKIM:** Copy exact TXT record from Zoho Mail Admin → Email Authentication
   - **DMARC:** `_dmarc` → `v=DMARC1; p=quarantine; rua=mailto:dmarc@yourdomain.in`
4. Generate a Zoho **App Password** for `SMTP_PASS` and `IMAP_PASS`.

### Step 3: Get Free LLM & Payment Webhook Keys (₹0)
- **Gemini Free Key:** `aistudio.google.com` → Create API Key → `GEMINI_API_KEY`
- **Groq Free Key (backup):** `console.groq.com` → `GROQ_API_KEY`
- **Razorpay (INR/UPI/Global):** `dashboard.razorpay.com` → API Keys + Webhooks → Point webhook URL to `https://your-vercel-domain/api/webhooks/razorpay` for events `payment.captured` & `payment_link.paid` → copy `RAZORPAY_WEBHOOK_SECRET`.
- **Telegram Alerts (optional):** Message `@BotFather` → `/newbot` → `TELEGRAM_BOT_TOKEN` & `TELEGRAM_CHAT_ID`.

### Step 4: Deploy to Vercel (₹0)
1. Push this repository to a **private** GitHub repository.
2. Import the repo into `vercel.com` (Framework Preset: Other; `vercel.json` handles build & routing).
3. Add all variables from `.env.example` into **Vercel Project Settings → Environment Variables**.
   - Generate strong 32-byte random hex strings for `SESSION_SECRET`, `CRON_SECRET`, and `UNSUBSCRIBE_SECRET`.
4. Deploy! Open your live URL and complete **First-Run Owner Setup** (12+ character password).

### Step 5: Enable Free Hourly Autonomous Cron
1. In your GitHub repo → **Settings → Secrets and variables → Actions**, add:
   - `APP_BASE_URL` = `https://your-vercel-domain.vercel.app`
   - `CRON_SECRET` = same secret you set in Vercel
2. Go to **Actions → Autonomous Acquisition Cron → Enable workflow**.

---

## 3. Gradual Outreach Warm-Up Schedule (Protect Sender Reputation)

Never blast 100 cold emails on day one from a new domain — you will land in spam permanently. The Marketing Agent enforces this built-in ramp automatically:

| Warm-Up Period | Daily Email Cap | Recommended Action |
|---|---|---|
| Days 1 – 7 | **10 emails / day** | Monitor inbox placement & bounce rate (< 3%) |
| Day 8 | **15 emails / day** | Automatic +5/day ramp begins |
| Day 10 | **25 emails / day** | Check variant reply rates in Marketing tab |
| Day 15+ | **50 emails / day** | Steady autonomous volume (~1,500 personalized touches/month) |

---

## 4. Compliance Rules Built Into the OS

- **Dry-Run Mode is ON by default.** Switching to **Live Autonomous** requires every mandatory gate in **Launch Checklist** to pass.
- **Cold Email:** Includes one-click signed unsubscribe link (`List-Unsubscribe` header + body link), your physical business address, AI disclosure, and spam-score blocking. Canada (`CA`) is consent-gated by default (CASL).
- **WhatsApp:** Autonomous WhatsApp messages are **strictly opt-in only** (`consent_whatsapp = true` or inbound reply) to comply with Meta Business Policy and prevent number bans.
- **LinkedIn:** Because LinkedIn prohibits DM automation bots, the Marketing Agent generates personalized LinkedIn outreach into a **1-click manual task queue** (Copy + Mark Done).
- **Closing Gate:** Deals mark **Closed-Won** and unlock onboarding **ONLY** after both SHA-256 click-to-accept e-signature AND HMAC-verified gateway payment settlement. Payment screenshots are never accepted.
