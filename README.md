# TICK · Rino Invest Group command centre

One screen for leads, the AI receptionist, the Bitrix24 pipeline, marketing spend and finance.

| Tab | What it shows | Who sees it |
|---|---|---|
| **Overview** | Headline numbers, animated company flow, open alerts | Head, Marketing, Accountant, Sales Head |
| **Receptionist** | Calls answered, where they went, languages, day/hour heatmap, line board | Head, Marketing, Sales Head |
| **Sales** | Pipeline per team, agent leaderboard, slow follow-up | Head, Sales Head, Team Heads (own team only) |
| **Marketing** | Leads by channel, cost per lead / qualified, campaigns, social & DMs | Head, Marketing |
| **Finance** | Spend, cost per deal, commission, deals won, CSV/Excel export | Head, Accountant |
| **Settings** | Connections, sync jobs, alert rules, agents' teams, users | Head |

**Stack:** Next.js 16 (App Router, TypeScript) · PostgreSQL + Drizzle ORM · Tailwind CSS 4 · Vercel (hosting + cron).
No paid UI libraries; charts are hand-written SVG.

---

## 1. Run it on your PC (Windows)

You need: **Node.js 20+**, **pnpm**, **Docker Desktop** (for the database), **VS Code**.

```powershell
# 1. Unzip into C:\dev\tick, then open a terminal there
cd C:\dev\tick

# 2. Install packages
pnpm install

# 3. Create your settings file
copy .env.example .env.local
#    Open .env.local and set AUTH_SECRET and CRON_SECRET to long random strings:
#    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# 4. Start the database (Docker Desktop must be running)
pnpm db:up

# 5. Create the tables
pnpm db:push

# 6. Load demo data (60 days of made-up leads, calls, spend) and the first admin login
pnpm db:seed

# 7. Start TICK
pnpm dev
```

Open **http://localhost:3000** and sign in with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from `.env.local`
(default `admin@rinoinvest.com` / `<set your own: see Settings → Users>`). **Change that password** in Settings → Who can sign in.

Already using your own `tick-db` container from earlier? Skip `pnpm db:up`. The `DATABASE_URL` is the same.

Useful commands:

| Command | What it does |
|---|---|
| `pnpm dev` | Run locally with hot reload |
| `pnpm db:studio` | Browse the database in your browser |
| `pnpm db:seed` | Reload demo data (wipes leads/calls/spend/agents, keeps users) |
| `pnpm db:clear` | Delete all data but keep users, agents and settings, before going live |
| `pnpm sync:bitrix` | Pull leads and deals from Bitrix24 now |
| `pnpm sync:all` | Run every sync and the alert check |
| `pnpm user:create <email> <password> <role> "<Name>"` | Add a login from the terminal |
| `pnpm typecheck` / `pnpm lint` / `pnpm build` | Checks before deploying |

---

## 2. Connect the real data

Every integration switches on when its keys are in `.env.local` (locally) or Vercel → Settings → Environment Variables (live).
**Settings → Connections** shows which are on. After changing `.env.local`, restart `pnpm dev`.

Before connecting real data, run `pnpm db:clear` so demo numbers don't mix with real ones.

### 2.1 Bitrix24 (start here)

1. Bitrix24 → **Applications → Developer resources → Other → Inbound webhook**.
   Permissions: **crm, user, im, telephony, calendar**. Copy the URL into `BITRIX_WEBHOOK_URL`.
2. Run `pnpm sync:bitrix` (or **Settings → Sync jobs → Bitrix24 full backfill**). Your Bitrix24 users appear under **Settings → Agents**.
3. In **Settings → Agents**, set each salesperson's team (Properties / Spain Business) and tick the team heads.
4. Recommended custom fields in Bitrix24 (CRM → Settings → Custom fields → Leads), then put their codes (e.g. `UF_CRM_1712345678`) in `.env.local`:
   - Team (list: Properties, Spain) → `BITRIX_FIELD_TEAM`
   - Language → `BITRIX_FIELD_LANGUAGE`
   - Qualified (yes/no) → `BITRIX_FIELD_QUALIFIED`
   - Campaign ID → `BITRIX_FIELD_CAMPAIGN_ID`
   - Deals: Commission (money) → `BITRIX_DEAL_FIELD_COMMISSION`
5. Set which lead statuses mean qualified, viewing and junk: `BITRIX_QUALIFIED_STATUSES`, `BITRIX_VIEWING_STATUSES`, `BITRIX_JUNK_STATUSES`.
   Find the status IDs in CRM → Settings → Statuses and dropdown lists.
6. **Live updates:** Bitrix24 → Developer resources → Other → **Outbound webhook**.
   URL `https://<your-app>/api/webhooks/bitrix`, events `ONCRMLEADADD, ONCRMLEADUPDATE, ONCRMLEADDELETE, ONCRMDEALADD, ONCRMDEALUPDATE, ONCRMDEALDELETE`.
   Copy its token into `BITRIX_OUTBOUND_TOKEN`. To test this from your PC, run `cloudflared tunnel --url http://localhost:3000` and use the tunnel address.
7. **15-minute rule inside Bitrix24 (no code):** CRM → Leads → Automation rules → on the first stage:
   *Change responsible person* (queue per team) → *Wait 15 min* → *Condition: no call activity* → *Notify team head* → *Wait 15 min* → *Notify Sales Head*.
   TICK's own alerts are a second safety net and show on the dashboard.

Speed to lead uses the first **outgoing call** logged on the lead in Bitrix24 (telephony or manual call activity).

### 2.2 Meta (Facebook / Instagram)

1. Meta Business Manager: complete **Business Verification**, create a **System User** with access to the ad account, Page and Instagram account.
2. Create an app at developers.facebook.com and generate a **system user token** with `ads_read`, `leads_retrieval`, `pages_show_list`, `pages_read_engagement`, `instagram_basic`, `instagram_manage_insights`.
   Some permissions need **App Review**, which can take a few weeks, so start early.
3. Fill in `META_ACCESS_TOKEN`, `META_AD_ACCOUNT_ID` (numbers only), `META_PAGE_ID`, `META_IG_USER_ID`.
   If the ad account isn't in AED, set `META_SPEND_TO_AED` (e.g. `3.6725` for USD).
4. **Lead Ads into Bitrix24:**
   - Easiest: use Bitrix24's own Facebook connector (CRM → CRM forms → Facebook). Keep `META_PUSH_LEADS_TO_BITRIX=false`.
   - Or let TICK do it (adds the campaign and team, round-robins to agents): set `META_APP_SECRET`, `META_VERIFY_TOKEN` (any word you choose),
     `META_PUSH_LEADS_TO_BITRIX=true`, then in the Meta app → Webhooks → Page → subscribe to `leadgen`
     with callback `https://<your-app>/api/webhooks/meta` and your verify token. **Don't use both** or leads will be duplicated.
5. Campaign team: campaigns whose name matches `SPAIN_CAMPAIGN_PATTERN` count as Spain Business; everything else counts as Properties.

### 2.3 LinkedIn

1. developer.linkedin.com → create an app linked to the company page → request **Advertising API** (and **Lead Sync** if needed). Approval is manual.
2. Generate a token with `r_ads`, `r_ads_reporting`, `r_organization_social`. Fill in `LINKEDIN_ACCESS_TOKEN`, `LINKEDIN_AD_ACCOUNT_ID`, `LINKEDIN_ORG_ID`.
3. LinkedIn tokens expire after 60 days, so put a reminder in your calendar to refresh it.
4. If the API returns a version error, update `LINKEDIN_VERSION` (format `YYYYMM`) to a version LinkedIn currently supports.

### 2.4 AI receptionist

See **[docs/AI-RECEPTIONIST.md](docs/AI-RECEPTIONIST.md)**: phone lines, the prompt, the four tools and the post-call fields.

### 2.5 WhatsApp (Gupshup)

1. Gupshup dashboard → your app → **Callback URL**: `https://<your-app>/api/webhooks/whatsapp?key=<CRON_SECRET>`.
   Every inbound message is then counted on the Marketing tab.
2. AI replies on WhatsApp (optional): set `WHATSAPP_AI_ENABLED=true`, `ANTHROPIC_API_KEY`, `GUPSHUP_API_KEY`, `GUPSHUP_SOURCE_NUMBER`, `GUPSHUP_APP_NAME`.
   The AI answers, collects name and need, then creates the Bitrix24 lead for the right team.
   ⚠️ If Gupshup also forwards the same number into Bitrix24 Open Channels, people would get two replies.
   Use the AI on one number only, or keep it off.

### 2.6 Alerts

- Email: create a free **Resend** account, verify your domain, set `RESEND_API_KEY`, `ALERT_FROM_EMAIL`, `ALERT_EMAILS` (comma separated).
- Bitrix24 notifications: set `ALERT_BITRIX_USER_IDS` (e.g. the Sales Head's Bitrix24 user ID).
- Thresholds (follow-up minutes, budgets, spikes, business hours) are in **Settings → Targets & alert rules**.

Rules: lead not called within N minutes (escalated after M), a channel silent for N hours in business hours,
daily spend over budget, cost-per-lead spike vs the last 14 days, a sync job that failed.

---

## 3. Put it live on Vercel

```powershell
git init; git add .; git commit -m "TICK"
gh repo create rinoinvestgroup/tick --private --source=. --push
vercel link
```

1. **Database:** Vercel → Storage → create a **Neon** Postgres database (or use AWS RDS next to rino_be).
   Copy its connection string into `DATABASE_URL`.
2. Vercel → Project → Settings → **Environment Variables**: add everything from your `.env.local`, with
   `APP_URL=https://tick.rinoinvest.com` and the production `DATABASE_URL`.
3. Create the tables in the production database once, from your PC:
   ```powershell
   $env:DATABASE_URL="<production connection string>"; pnpm db:push; pnpm user:create you@rinoinvest.com "StrongPass!23" head "Your Name"
   ```
4. Deploy: `vercel --prod`, then add the domain `tick.rinoinvest.com` in Vercel → Domains.
5. Update every webhook URL (Bitrix24, Meta, Retell, Gupshup) to the live address.
6. **Cron:** `vercel.json` runs the Bitrix24 sync every 15 min, ads every 3 h, social daily and alerts every 5 min.
   Vercel's Hobby plan only allows daily cron jobs; the **Pro plan** is needed for these schedules.
   Vercel sends `CRON_SECRET` automatically, so make sure it's set.

---

## 4. How it's built

```
src/
  app/
    (dash)/overview, receptionist, sales, marketing, finance, settings   ← pages
    login/                                                               ← sign-in page
    api/
      auth/login, auth/logout        ← sessions (signed cookie, 7 days)
      cron/[job]                     ← bitrix | bitrix-full | ads | social | alerts
      webhooks/bitrix                ← live lead/deal updates from Bitrix24
      webhooks/meta                  ← Lead Ads → Bitrix24
      webhooks/voice                 ← AI receptionist call events
      webhooks/whatsapp              ← Gupshup inbound messages (+ optional AI reply)
      voice/tools/[tool]             ← tools the AI calls mid-call
      export/finance                 ← CSV / Excel for the accountant
  db/schema.ts                       ← all tables
  jobs/                              ← sync jobs and alert rules
  lib/integrations/                  ← Bitrix24, Meta, LinkedIn, Gupshup, Claude, alerts
  lib/metrics.ts                     ← every number on the dashboard (SQL)
  lib/roles.ts                       ← who sees which tab
  components/                        ← charts, flow map, layout
  proxy.ts                           ← sign-in check on every page
scripts/                             ← seed, clear, create user, run jobs
docs/AI-RECEPTIONIST.md
```

**Tables:** `leads`, `deals`, `agents` (from Bitrix24) · `calls` (AI receptionist) · `ad_spend_daily` (Meta, LinkedIn) ·
`social_daily` · `dm_messages` · `alerts` · `sync_runs` · `settings` · `users`.

**Definitions** (also on the Overview page):
- *Speed to lead*: average minutes from lead created to first outgoing call in Bitrix24.
- *Cost per ad lead*: Meta + LinkedIn spend ÷ leads from those channels.
- *Cost per deal*: all ad spend ÷ all deals won in the period (any channel).
- Days are counted in `DISPLAY_TIMEZONE` (Asia/Dubai).

## 5. Before going live: checklist

- [ ] `pnpm db:clear` to remove the demo data
- [ ] Strong `AUTH_SECRET` and `CRON_SECRET` set in Vercel
- [ ] Admin password changed; one login per person, with the right role
- [ ] Agents' teams set in Settings
- [ ] Bitrix24 full backfill run once
- [ ] Each webhook tested with one real lead / call / message
- [ ] Call recording notice in the AI greeting
