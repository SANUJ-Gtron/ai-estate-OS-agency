# Real Estate Acquisition OS v4

Autonomous, compliance-first Client Acquisition OS built from scratch for selling real-estate automation workflow templates globally — engineered to deploy for **strictly under ₹1,000 upfront**.

## Architecture Overview

```text
realestate-acquisition-os/
├── api/
│   └── index.js                 # Vercel serverless Express entrypoint
├── server/
│   ├── app.js                   # Express app factory (helmet, rate-limit, routes, SPA)
│   ├── index.js                 # Local Node server entrypoint
│   ├── config/env.js            # Zod fail-fast environment validator
│   ├── db/
│   │   ├── pool.js              # Postgres / Supabase pool + transactions
│   │   └── migrate.js           # Idempotent schema.sql runner
│   ├── lib/security.js          # scrypt auth, SHA-256, HMAC, unsubscribe tokens, SSRF guard
│   ├── middleware/auth.js       # Cookie sessions, CSRF header check, RBAC, audit logs
│   ├── services/
│   │   ├── pricing.js           # India ₹60k base, PPP scaling (>=1.0x), monotonic escalation, floor check
│   │   ├── budget.js            # ₹1,000 hard-cap Budget Guard + daily usage counters
│   │   ├── llm.js               # Gemini -> Groq -> OpenRouter -> deterministic router + DB cache
│   │   ├── compliance.js        # Spam scorer, warm-up ramp, opt-out suppression, launch checklist
│   │   └── channels.js          # SMTP/IMAP, opt-in WhatsApp, Telegram, Razorpay/Stripe/PayPal HMAC
│   ├── agents/
│   │   ├── runner.js            # Shared agent execution wrapper + agent_runs logging
│   │   ├── leadHunter.js        # OpenStreetMap Overpass discovery + SSRF website audit + MX
│   │   ├── marketing.js         # Adaptive multi-step sequences + warm-up + LinkedIn manual queue
│   │   ├── negotiation.js       # Multilingual live replies, floor refusal, autonomous handoff
│   │   ├── closing.js           # Click-to-accept SHA-256 contracts, payment links, auto-onboarding
│   │   └── pricingAndCompliance.js
│   └── routes/
│       ├── auth.js              # Setup, login, logout, session status
│       ├── api.js               # Authenticated dashboard & agent REST API
│       └── public.js            # Contracts, unsubscribe, web chat, HMAC webhooks, cron
├── frontend/                    # React 18 + Vite 6 + Vanilla CSS (12 lazy-loaded views)
├── supabase/schema.sql          # 24 tables + RLS enabled on every table
├── .github/workflows/cron.yml   # Free GitHub Actions hourly autonomous tick
├── scripts/deploy.sh & .bat     # One-click validate, build, migrate, deploy
├── docs/
│   ├── GO-LIVE-GUIDE.md         # Complete ₹1,000-or-less setup & DNS/warm-up guide
│   ├── LAUNCH-CHECKLIST.md      # Pre-flight verification checklist
│   └── API-CONTRACT.md          # Complete API specification
├── tests/system.test.js         # End-to-end integration test suite against real PostgreSQL 16
├── vercel.json
└── .env.example
```

## Quick Start (Local Development)

```bash
cp .env.example .env
# Set DATABASE_URL to your Supabase or local Postgres 16 URI
npm install
npm run build
npm run migrate
npm start
```

Open `http://localhost:4000` and create your Owner account on first run.

## Running Tests

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5433/reaos_test npm test
```

See [docs/GO-LIVE-GUIDE.md](docs/GO-LIVE-GUIDE.md) for the complete ₹1,000-or-less production deployment walkthrough.
