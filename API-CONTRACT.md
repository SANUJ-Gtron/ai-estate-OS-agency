# API Contract (v4)

All endpoints are JSON under `/api`, served from the same origin as the frontend.

- **Auth:** the server sets an httpOnly cookie `reaos_sid` on login. The frontend must call `fetch(url, { credentials: 'include' })`.
- **CSRF:** every non-GET request MUST send the header `X-Requested-With: reaos`.
- **Errors:** errors use HTTP status ≥ 400 with the body `{ "error": "message" }`. Some errors add extra fields, such as `failing`.
- **Roles:** `owner` > `admin` > `operator` > `viewer`. Mutations need operator or higher. Settings, pricing, and budget changes need admin or higher.

## Shared shapes

```ts
Lead = { id, company, name, email, phone, website, country, city, source, score, stage,
         techStack: string[], sizeSignal: 'small'|'mid'|'large'|null, language, consentWhatsapp: boolean,
         lastContactAt, nextActionAt, createdAt, notes }
Stage keys: discovered, enriched, enrolled, contacted, replied, negotiating, contract_sent,
            closed_won, onboarded, opted_out, disqualified, exception
AgentKey: lead_hunter | marketing | negotiation | closing | pricing | compliance
Run = { id, agent, status: 'running'|'success'|'error'|'skipped', trigger: 'manual'|'cron'|'event',
        summary, input, output, error, startedAt, finishedAt, durationMs }
```

## Auth
| Method | Path | Body | Response |
|---|---|---|---|
| GET | /api/health | – | `{ ok, version, db }` |
| GET | /api/auth/status | – | `{ setupRequired, user: {id,name,email,role} \| null }` |
| POST | /api/auth/setup | `{name,email,password}` (password ≥ 12 chars, only allowed while no users exist) | `{ user }` |
| POST | /api/auth/login | `{email,password}` | `{ user }` |
| POST | /api/auth/logout | – | `{ ok: true }` |

## Dashboard
`GET /api/dashboard` returns:
```
{ mode: 'dry_run'|'live',
  kpis: { leadsTotal, leadsToday, enrolled, replied, negotiating, closedWon, revenueInr,
          openExceptions, sentToday, dailySendCap },
  funnel: [{ stage, label, count }],
  recentRuns: Run[] (max 8),
  budget: { capInr, spentInr },
  currentBaseInr }
```

## Leads & pipeline
- `GET /api/leads?stage=&country=&q=&minScore=&limit=50&offset=0` returns `{ leads: Lead[], total }`
- `POST /api/leads` with `{company, name?, email?, phone?, website?, country, city?, notes?}` returns `{ lead }`
- `PATCH /api/leads/:id` with `{stage?, notes?, consentWhatsapp?}` returns `{ lead }`
- `GET /api/pipeline` returns `{ stages: [{ key, label, count, leads: Lead[] (max 50) }] }`. The kanban stages are discovered, enriched, enrolled, contacted, replied, negotiating, contract_sent, closed_won, and onboarded.

## Agents
- `GET /api/agents` returns `{ agents: [{ key, name, description, enabled, lastRunAt, lastStatus, runs24h, errors24h }] }`
- `PATCH /api/agents/:key` with `{ enabled }` returns `{ agent }`
- `POST /api/agents/:key/run` with `{ params? }` returns `{ run: Run }`
  - lead_hunter params: `{ country (ISO-2), city, limit (1-50), minScore (0-100), requireEmail, techFilter: 'any'|'no_crm'|'no_chat', enrich: boolean }`
  - marketing params: `{ maxSends? }`
  - pricing params: none (runs the escalation check)
  - compliance params: none (runs the deliverability/opt-out audit)
  - closing params: none (processes pending closes)
  - negotiation params: none (processes the inbound queue, including IMAP if configured)
- `GET /api/agents/runs?agent=&limit=50` returns `{ runs: Run[] }`

## Marketing / outreach
- `GET /api/sequences` returns:
  ```
  { sequences: [{ id, name, channel, steps: [{ step, delayDays, subjectVariants: string[], body }] }],
    variantStats: [{ variant, sent, replies, replyRate }],
    warmup: { day, capToday, sentToday, maxCap } }
  ```
- `GET /api/outreach?status=&limit=50` returns `{ messages: [{ id, leadId, company, channel, step, subject, body, status, spamScore, language, variant, sentAt, createdAt, blockReason }] }`. Status is one of `queued | sent | simulated | blocked | failed | manual_task | done`.
- `POST /api/outreach/:id/complete` marks a LinkedIn manual task as done and returns `{ message }`

## Conversations & negotiation
- `GET /api/conversations?limit=50` returns `{ conversations: [{ id, leadId, company, channel, language, status, lastMessageAt, lastMessagePreview }] }`
- `GET /api/conversations/:id` returns `{ conversation, messages: [{ id, direction: 'in'|'out', body, language, intent, status, createdAt }], negotiation: { currency, listPrice, floorPrice, currentOffer, round, status } | null }`
- `POST /api/conversations/:id/reply` with `{ body }` returns `{ message }` (a manual override reply)
- `POST /api/negotiation/simulate` with `{ message, country }` returns `{ language, intent, reply, offer: {currency, listPrice, floorPrice, offered} | null, action }`. Nothing is sent.
- `POST /api/public/chat` (public, rate-limited) with `{ sessionId?, name?, email?, message }` returns `{ sessionId, reply }`

## Pricing
- `GET /api/pricing` returns:
  ```
  { config: { baseInr, currentBaseInr, maxDiscountPct, escalationPct, escalateEveryDays, escalateEveryClients,
              lastEscalatedAt, closedSinceEscalation, nextEscalationAt },
    countries: [{ code, name, currency, multiplier, fxInrPerUnit, listPrice, floorPrice, inrEquivalent }],
    history: [{ id, oldBaseInr, newBaseInr, reason, createdAt }] }
  ```
- `PUT /api/pricing/config` with `{ baseInr?, maxDiscountPct?, escalationPct?, escalateEveryDays?, escalateEveryClients?, confirmDecrease? }` returns the same shape as GET. A decrease without `confirmDecrease: true` returns 409.
- `PUT /api/pricing/countries/:code` with `{ multiplier?, fxInrPerUnit? }` returns the GET shape. The multiplier is clamped to ≥ 1.
- `POST /api/pricing/quote` with `{ country, discountPct }` returns `{ country, currency, listPrice, floorPrice, requestedPrice, allowed, reason }`
- `POST /api/pricing/escalate-now` (admin) returns the GET shape

## Deals
- `GET /api/deals` returns `{ deals: [{ id, leadId, company, country, currency, amount, amountInr, status, signedAt, paidAt, paymentProvider, paymentLinkUrl, contractUrl, closedAt, onboardedAt, createdAt }] }`. Status is one of terms_accepted, contract_sent, closed_won, onboarded, or cancelled.

## Exceptions
- `GET /api/exceptions?status=open|resolved|all` returns `{ exceptions: [{ id, type, severity: 'low'|'medium'|'high', leadId, company, title, detail, status, createdAt, resolvedAt, resolution }] }`
- `POST /api/exceptions/:id/resolve` with `{ resolution, action: 'approve'|'reject'|'dismiss' }` returns `{ exception }`

## Budget Guard
- `GET /api/budget` returns:
  ```
  { capInr, spentInr, remainingInr, blocked,
    ledger: [{ id, item, category, amountInr, note, createdAt }],
    usage: { llmCallsToday, llmCacheHitsToday, emailsToday },
    recommended: [{ item, estInr, note }] }
  ```
- `POST /api/budget/ledger` with `{ item, category, amountInr, note? }` returns the budget shape. It returns 409 if the entry would exceed the cap.
- `DELETE /api/budget/ledger/:id` returns the budget shape

## Settings, launch, compliance, audit
- `GET /api/settings` returns:
  ```
  { settings: { mode, liveSince, companyName, senderName, senderEmail, physicalAddress, warmupStart,
                warmupIncrement, warmupMaxCap, minLeadScore, blockedCountries: string[],
                consentRequiredCountries: string[], aiDisclosure, autoReply, onboardingDeliveryUrl, calendarUrl },
    integrations: [{ key, label, configured, detail }] }
  ```
- `PUT /api/settings` with a partial settings object returns the GET shape. Switching to `mode: 'live'` while the checklist is not ready returns 412 `{ error, failing: string[] }`.
- `GET /api/launch-checklist` returns `{ ready, items: [{ key, label, ok, detail, required }] }`
- `GET /api/compliance/opt-outs` returns `{ optOuts: [{ id, email, phone, reason, source, createdAt }] }`
- `POST /api/compliance/opt-outs` with `{ email?, phone?, reason? }` returns `{ optOut }`
- `POST /api/compliance/spam-check` with `{ subject, body }` returns `{ score, verdict: 'good'|'risky'|'blocked', issues: string[] }`
- `GET /api/audit?limit=100` returns `{ logs: [{ id, actor, action, entity, entityId, detail, ip, createdAt }] }`

## Public / machine endpoints (not used by the dashboard)
- `GET /contract/:token`: server-rendered agreement page. `POST /contract/:token/accept`: the accept form.
- `GET /unsubscribe?t=TOKEN`: one-click opt-out page
- `POST /api/webhooks/razorpay` (X-Razorpay-Signature), `/api/webhooks/stripe` (Stripe-Signature), `/api/webhooks/paypal` (verified through the PayPal API), `/api/webhooks/whatsapp` (X-Hub-Signature-256)
- `POST /api/cron/tick` and `POST /api/cron/:job` require `Authorization: Bearer CRON_SECRET`. Jobs: discover, outreach, inbound, closing, pricing, compliance.
