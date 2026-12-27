# Pre-Launch Checklist (Dry-Run → Live Autonomous)

Before toggling **Live Autonomous** in **Settings**, verify every item below:

- [ ] **Owner Account Created:** Signed in with a unique 12+ character password.
- [ ] **Database RLS Verified:** `supabase/schema.sql` executed cleanly; all 24 tables show RLS enabled in Supabase Table Editor.
- [ ] **Domain DNS Authenticated:** SPF, DKIM, and DMARC TXT records return PASS via MXToolbox / mail-tester.
- [ ] **Sender Identity Configured:** Real custom-domain `senderEmail` and physical mailing address saved in **Settings**.
- [ ] **SMTP + IMAP Tested:** Outbound SMTP credentials set (and IMAP set if you want automatic inbound email negotiation).
- [ ] **Payment Webhook Secret Set:** `RAZORPAY_WEBHOOK_SECRET` (and/or Stripe/PayPal) configured and verified against your live URL.
- [ ] **Secrets Hardened:** Unique random 32+ char `SESSION_SECRET`, `CRON_SECRET`, and `UNSUBSCRIBE_SECRET` set in Vercel.
- [ ] **Budget Guard Audited:** All setup expenses logged in **Budget Guard** with total ≤ ₹1,000.
- [ ] **Dry-Run End-to-End Tested:** Run Lead Hunter, Marketing Agent, and Multilingual Negotiation Simulator once in Dry-Run mode to inspect generated emails and pricing floors before switching Live.
- [ ] **Contract Template Reviewed:** Have a local legal professional review the default agreement text in `server/agents/closing.js` for your jurisdiction.
