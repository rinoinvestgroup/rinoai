# TICK — status handoff (updated 2026-12-01, simplify mode)

TICK is Rino Invest Group's internal command centre: leads, AI receptionist, sales pipeline, marketing, finance, and (Phase 8)
a Content Studio for social media. This file says what is done, how it was verified, the rules you must follow, and what is
needed to continue. Read it fully before changing anything.

> **Current focus (owner, 2026-12-01): SIMPLIFY MODE.** The only goal is automated **Instagram + Facebook** content.
> Keep every Phase 8 safety rule; everything else waits (list in `docs/HANDOVER.md`). Sections 0–0.5 below are current;
> sections 1–9 are the earlier detailed history and rules (rules still apply).

---

## 0. Overview — how it works now

### 0.1 Company flow (what we post about, in management's order)
| # | Priority | Website | Content kind | Source of facts |
|---|---|---|---|---|
| 1 | Spain Business Formation | https://spain.rinoinvest.com | `spain-business` (tip list, tip story) | `content/knowledge/spain-business-formation.md` → "Post-ready facts" |
| 2 | Spain Properties | rinoproperties.com | `spain-property` (carousel, story) | rino_be listings (Spain) |
| 3 | Dubai Properties | rinoproperties.com | `dubai-property` (hero post, story) | rino_be listings (Dubai, **only with `dld_permit_number`**) |
| 4 | Rino Invest | rinoinvest.com | `company` (tip card) | `about-rino.md` and other post-ready facts |
| – | Market insight | — | `insight` (big number) | a post-ready fact with a number (e.g. "450+ million EU consumers") |

Pillar split (Settings → Brand): Spain business formation & education 35 · Spain properties 25 · Dubai properties 20 ·
Market insight 10 · Team/company 10. Offices: Dubai (Deira) and Málaga.

### 0.2 Weekly workflow
```
Every 6 h        rino_be listings API ──► listings_cache (226 listings)
Monday 07:00     PLAN (code, no AI) ──► 7 items for the week, from Brand frequency + pillars + priorities
  (Dubai time)     │  Dubai items only with a permit number; listings not used in the last 4 weeks
                   ▼
                 WRITE (Claude) ──► Instagram + Facebook captions, hashtags (Arabic optional, flagged)
                   │  code adds: DLD permit number, tracking code TK-yyww-nn, UTM / WhatsApp links
                   ▼
                 CHECK (code) ──► every number traced to listing data / knowledge; banned phrases (golden visa,
                   │              yield, guaranteed…); permit; caption limits; tracking code → blocking flags
                   ▼
                 RENDER (code) ──► branded PNGs (Rino navy/gold, permit number on Dubai images)
                   ▼
                 status "needs_review" ──► NOTIFY owner (email via Resend or Bitrix24)        [C – to build]
                   ▼
Owner on phone   /content page: Approve · Fix (note → Claude rewrites) · Skip                 [C – to build]
                   ▼  (only status "approved" + approved_by can ever be published — rule 1)
Every 15 min     PUBLISH due approved items to Instagram + Facebook                           [D – dry run until "go live"]
```

### 0.3 Size and numbers
- Per week: **7 items** = Instagram 4 feed posts (3 of them also on Facebook) + 3 Instagram stories; ~10–12 images
  (carousels have 4 slides). Typical week: Spain business ×2, Spain property ×2, Dubai ×1, insight ×1, company ×1.
- Image sizes: feed 1080×1350 (portrait), square 1080×1080, story 1080×1920, LinkedIn 1200×627 (LinkedIn later).
- Listings: 226 in TICK (Spain 132, Dubai 94); Dubai with permit number **35** (only these can be posted).
- Captions: Instagram ≤ 2,200 characters and ≤ 30 hashtags (we use ≤ 15); stories < 40 words.
- Claude: model from `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), ~7 calls per week + 1 per "Fix".

### 0.4 Status of the simplify plan
| Step | What | Status |
|---|---|---|
| A | Knowledge files filled from the 3 public websites (with source URLs) | ✅ `2b7acf7` |
| B | Planner + caption writer + compliance checker + tracking codes | ✅ `2b7acf7` (captions untested live: no API key yet) |
| C | One `/content` page (preview, caption, flags, Approve / Fix / Skip), phone-friendly, weekly notification | Next |
| D | Instagram + Facebook publishing, dry run until Meta token + "go live" | After C |
| E | Schedules: Mon 07:00 content week · every 15 min publish · every 6 h listings | After D |

Useful commands: `pnpm content:preview` (next week's plan + images, nothing saved) ·
`pnpm exec tsx scripts/run-job.ts content-week` (plan + write + render for real) · `pnpm exec tsx scripts/run-job.ts listings`.

### 0.5 What the owner needs to do
**Now (blocks real captions):**
1. Add `ANTHROPIC_API_KEY` to `.env.local` (console.anthropic.com → API Keys → Create Key). Don't paste it in chat.

**For C (notification), pick one:**
2. Email: `RESEND_API_KEY` + `ALERT_EMAILS` (resend.com → API Keys), or
3. Bitrix24: your Bitrix24 user ID for `ALERT_BITRIX_USER_IDS` (the webhook already works).

**Content quality (not blocking):**
4. Settings → Brand: WhatsApp number (site shows +971 50 597 7487 — confirm), hashtags, websites.
5. Spain team: confirm the Spain company-setup numbers (sites disagree: 2–4 months / 2–4 weeks / 4–8 weeks; €15,840; €3,000 vs €3,010)
   and skim `content/knowledge/spain-business-formation.md`.
6. Website team: remove "Golden Visa" from the rinoinvest.com blog article and the rinoproperties.com footer.
7. Compliance: is the DLD permit number enough, or is the QR required? Then tick "Confirmed by compliance".
8. Optional: 10–20 past posts in Settings → Brand → Past posts.

**For D (publishing) and going online:**
9. Meta: Facebook Page ID, Instagram professional account ID, and a token with `pages_manage_posts`,
   `instagram_content_publish` (+ read permissions). Nothing goes live until you say "go live".
10. Put TICK online (Phase 4 minimum): GitHub login (`gh auth login`), Vercel account/plan, a production database
    (Neon via Vercel or AWS RDS), the domain (e.g. tick.rinoinvest.com), and `BLOB_READ_WRITE_TOKEN` (Instagram needs public image URLs).

- Repo: `F:\rino AI\RINOAI` (Windows 11, PowerShell 5.1 + Git Bash; the path contains a space, so quote it)
- Branch: `phase-8-content-studio` (no remote yet; `gh` is not logged in)
- Owner: Mohammed (full-stack developer, Rino Invest Group, Dubai). He does all clicks in third-party dashboards himself.

---

## 1. Rules (from the owner's brief, binding)

1. Work in phases/steps, in order. At the end of each step: run `pnpm typecheck` and `pnpm lint`, show what was verified
   (screenshots/PNGs for anything visual), commit on the branch, then **STOP and wait for "continue"**.
2. Never invent credentials, IDs or URLs. Ask the owner and wait. Never print full secrets back. Never commit `.env.local`.
3. Before changing code: explain what's wrong and the smallest fix.
4. Don't upgrade dependencies (keep `postgres` on 3.x and `next` on 16.4.x). Don't loosen pnpm's security settings.
5. Never delete data in Bitrix24, Meta, LinkedIn or Gupshup. TICK only reads, except creating leads/comments/to-dos in
   Bitrix24 through its webhooks and tools. rino_be/rino_frontend/rino_admin: **read only, never modify**.
6. `pnpm db:seed` and `pnpm db:clear` wipe TICK's tables: never run them without asking. **Don't run them in Phase 8 at all.**
7. `pnpm db:push` only after showing the owner the schema changes and getting a yes.
8. Plain, short language. Tell the owner exactly where to click in third-party dashboards.
9. Don't break what works: existing tabs, syncs, webhooks and the Bitrix24 data must keep working.

### Phase 8 extra rules (`docs/PHASE-8-CONTENT-STUDIO.md`)
1. **Approval is mandatory.** The publisher may only publish items with status `approved` AND `approved_by` set. No flag,
   setting or code path may skip approval, not even for "test" posts on live accounts.
2. **No invented facts.** Prices, sizes, bedrooms, handover dates, payment plans, yields and availability only from listing
   data or text the owner provides. Build a checker that traces every number in a caption/creative to source data.
3. **Dubai advertising permit (Trakheesi).** Any post about a specific Dubai property needs its DLD permit number (and QR
   where required). Missing permit = blocked from approval with a clear message. Rules are configurable in Settings → Brand;
   compliance must confirm them before go-live.
4. **No fake people or fake property photos.** No AI images that look like a real property; no made-up testimonials, quotes,
   reviews or "sold" claims. AI images only for abstract backgrounds, textures, icons, maps, clearly illustrative scenes.
   Real listings always use real listing photos.
5. **Spain:** Spain ended its "golden visa" through property investment in 2025. Never promote it.
6. New keys go in `.env.local` and `.env.example` (empty) only.
7. Don't break Phase 1–2 work.

---

## 2. Stack and environment

- Next.js **16.4.6** (App Router, Turbopack). **Breaking changes vs older Next:** middleware is `src/proxy.ts`; read the
  bundled docs in `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`).
- React 19.3, TypeScript, Tailwind 4, hand-written SVG charts.
- PostgreSQL 17 in Docker (container `tick-db`, volume `tickdb`, `docker-compose.yml`), Drizzle ORM + drizzle-kit push.
- pnpm 12.23.0, Node 24.16.0, Docker 29.9.3.
- Auth: own sessions, JWT HS256 via `jose` (`src/lib/session.ts`), cookie `tick_session`. Roles in `src/lib/roles.ts`.
- Jobs: `pnpm exec tsx scripts/run-job.ts <job>`; also "Run now" in Settings and `/api/cron/<job>` (`vercel.json` schedules).

### Commands
| Command | What it does |
|---|---|
| `pnpm dev` | dev server on http://localhost:3000 |
| `pnpm typecheck` / `pnpm lint` | must pass after every change |
| `pnpm db:push` | apply `src/db/schema.ts` (ask first) |
| `pnpm exec tsx scripts/run-job.ts bitrix` / `bitrix-full` / `listings` / `alerts` | run a job |
| `pnpm creative:samples` | render all templates with SAMPLE data → `public/creatives/samples/` |
| `pnpm creative:listings` | render listing templates with real listings → `public/creatives/listings/` |
| `pnpm db:seed` / `pnpm db:clear` | **wipe tables — never without the owner's OK** |

### Environment variables (names only; values live in `.env.local`, never commit it)
Set and working: `AUTH_SECRET`, `CRON_SECRET`, `DATABASE_URL` (local Docker), `BITRIX_WEBHOOK_URL` (scopes: crm, user, im,
telephony, calendar), `RINO_BE_API_URL`.
Still default/empty: `BITRIX_QUALIFIED_STATUSES` (=PROCESSED), `BITRIX_JUNK_STATUSES` (=JUNK), `BITRIX_VIEWING_STATUSES`,
`BITRIX_FIELD_*`, `BITRIX_OUTBOUND_TOKEN`, `BITRIX_TEAM_*`, all `META_*`, `LINKEDIN_*`, `RETELL_API_KEY`, `TRANSFER_*`,
`LISTINGS_API_URL` (receptionist; intentionally empty, see §6), `GUPSHUP_*`, `WHATSAPP_AI_ENABLED`, **`ANTHROPIC_API_KEY`**
(owner will add it himself before 8.4), `RESEND_API_KEY`, `ALERT_*`, `BLOB_READ_WRITE_TOKEN`, `IMAGE_PROVIDER` (=none),
`OPENAI_API_KEY`, `GOOGLE_API_KEY`, `CANVA_*`, `CREATOMATE_API_KEY`, `SHOTSTACK_API_KEY`, `ELEVENLABS_API_KEY`.

---

## 3. Phase status

| Phase | Status |
|---|---|
| 1 — Run locally | ✅ Done. `tick-db` didn't exist; created with `pnpm db:up` (owner approved). |
| 2 — Bitrix24 sync | ⏸ Partly done. Steps 1–4 ✅. **Step 5 (agent teams) ON HOLD until the owner's boss confirms.** Steps 6–10 not started. |
| 3 — Live Bitrix24 updates + alerts | Not started |
| 4 — GitHub + Vercel deploy | Not started. TICK is **not on Vercel yet**. `gh` not logged in. |
| 5 — Meta + LinkedIn | Not started (8.7 real publishing waits for this) |
| 6 — AI receptionist + WhatsApp | Not started. Receptionist prompt already updated for rule 5 (see 8.2). |
| 7 — Go-live checklist | Not started |
| 8 — Content Studio | In progress, see below |

### Phase 8 order chosen by the owner
8.0 → 8.1 → 8.2 → 8.5 → 8.3 → **8.4 (next)** → 8.6 → 8.8 → 8.7 (dry run only) → 8.9.
If a step needs something from the owner: ask, use clearly marked placeholders/sample data where safe, continue with the
parts that don't need it, and list what's waiting.

| Step | Status | Commit |
|---|---|---|
| 8.0 Safety net (git repo, branch) | ✅ | `54762c8` "Before Phase 8" |
| 8.1 Rino brand colours (light theme) | ✅ | `613c76b` |
| 8.2 Data model, brand profile, `content` role | ✅ | `9eb98c7` |
| 8.5 Creative templates (EN + AR), storage, providers | ✅ | `3623319` |
| 8.3 Listings sync, knowledge files, past posts | ✅ | `1793c4b` |
| 8.4 Claude planner, writer, compliance checker | **Next** | — |
| 8.6 Content tab (review + approval) | Not started (placeholder page exists) | — |
| 8.8 Results and learning | Not started | — |
| 8.7 Publishing (**dry run only** until Phase 5 access) | Not started | — |
| 8.9 Schedules, docs, final checks | Not started | — |

---

## 4. What was done, step by step

### Phase 1–2 (Bitrix24)
- Backfill (180 days) imported: 28 users/agents, 4,967 leads (908 in last 90 days), 6 deals (2 won), 1 first call.
  Bitrix24 has only 17 deals in total (pipelines Off-Plan, Secondary, Rental). Portal times are UTC+3.
- Demo data cleared (`db:clear`, approved), demo agents 101–108 deleted (approved).
- Findings: no call activities logged on leads in the last 30 days → "speed to lead" stays empty until agents log calls
  (working-habit issue). Most leads show channel "Other" and no team: that's Phase 2 steps 5–8 (not a bug).
- `src/jobs/channel.ts`: `s.includes("CALL")` classifies any call source as `ai_call` → review in Phase 2 step 7.
- User 735 "Marketing" looks like a shared account; user 9 "SAABSOFT Support" looks like a vendor → ask when doing teams.
- Fixes: duplicate React key in `StackedBars.tsx` (deduped ticks).

### 8.1 Rino brand (light theme only — owner's choice; no dark mode, no toggle)
- Tokens in `src/app/globals.css` `:root` (navy `#0b1d3a` text, gold `#c9a84c` accent, `--accent-ink #8a6a1e` for gold text).
  All text passes WCAG AA; chart colours validated for colour-blindness on white.
- Fonts via `next/font`: Inter (body), Playfair Display (titles). Logo `public/rino-logo.png` (960×152, from the
  rinoinvestgroup site), favicons `src/app/favicon.ico`, `icon.png`, `apple-icon.png`.
- `src/proxy.ts` matcher excludes brand images and `creatives/` so they load signed out.
- Fixes: overlapping chart date labels (`src/components/charts/axis.ts`), Finance/Settings tables wrapped for 400 px.

### 8.2 Data model
- Tables: `listings_cache`, `content_items`, `content_assets`, `content_metrics`, `content_events` (+ `content_examples` in 8.3).
  `content_items.approved_by` + status are what the publisher must check (rule 1). `compliance` is a JSON column
  (`ComplianceResult` type in `src/db/schema.ts`).
- Brand profile = row `settings.key = 'brand'` (zod schema in `src/lib/brand.ts`), edited at **`/settings/brand`**
  (Head + Marketing). Contains voice, words to use/avoid, priorities, pillars, per-platform languages/frequency/best
  times/hashtags, CTAs, **regulatory notes** (Spain golden-visa note, permit note), **permit (Trakheesi) settings**
  (required, label, QR required, QR position, QR min size, "confirmed by compliance" → yellow banner until ticked).
- Role `content` ("Content / Social media"): sees only the Content tab; can draft, **cannot approve**.
  `APPROVER_ROLES = head, marketing`, helper `canApprove()` in `src/lib/roles.ts`. Marketing sees a "Brand" nav item.
- Content tab `/content`: placeholder until 8.6.
- Rule 5: `src/lib/receptionist.ts` "Spain residency / Golden Visa" → "Spain residency and investment questions".
  `scripts/seed.ts` demo data: "Spain Golden Visa" → "Spain Investment". (If the prompt is already in Retell, update it there.)

### 8.5 Creatives (`src/lib/creative/`)
- Built-in renderer: JSX templates → PNG with `next/og` `ImageResponse` (`index.tsx`). Sizes: 1080×1350, 1080×1080,
  1080×1920, 1200×627.
- Templates (`templates.tsx`): `listing-hero`, `listing-carousel` (cover + one fact per photo + CTA slide),
  `market-insight` (needs a number AND a source, else blocked), `tip-card`, `tip-list` (8.3), `story-frame`
  (keeps Instagram UI zones + sticker area clear), `greeting`.
- **Arabic:** Satori mis-spaces Arabic words and crashes on Noto/Amiri fonts (tested). Arabic text is drawn by
  `sharp`/Pango with the **Cairo** font, one image per line, stacked at our own line height (`arabic.ts`, `kit.tsx` `T()`).
  Fonts (OFL) in `src/lib/creative/fonts/` (Inter, Playfair, Cairo; `.woff`, Satori can't read woff2).
  Playfair has old-style figures, so display text containing prices/long numbers switches to Inter Bold.
- Rules built in: Dubai listing without permit number → `CreativeBlocked("permit_missing")`; permit card (number + QR)
  is a flex sibling in the corner set in Brand, so nothing can overlap it; listing facts come only from listing fields
  (`listingFacts()` in `kit.tsx`); listing templates refuse generated backgrounds; red "SAMPLE DATA" strip on sample
  renders, navy "PREVIEW · NOT APPROVED FOR PUBLISHING" strip on real-data renders (`sample` / `preview` flags).
- Optional providers, all OFF: Canva (`canva` in `index.tsx`; Autofill needs Canva Enterprise), AI images
  (`ai-image.ts`, prompt guard appended, `IMAGE_PROVIDER=none`), video (`video.ts`, reels = "produce manually").
- Storage `src/lib/storage.ts`: Vercel Blob (public) when `BLOB_READ_WRITE_TOKEN` is set, else `public/creatives/`
  (gitignored). Owner decision: **stay local until Phase 4** (TICK not on Vercel yet).
- Preview route: `GET /api/creative/preview?t=<template>&lang=en|ar&size=&market=spain&slide=` (head/marketing/content).
- Dependencies added: `@vercel/blob` 2.9.0; `sharp` made direct at the already-installed 0.35.5. Nothing upgraded.
- `next.config.ts`: `outputFileTracingIncludes` for fonts, logo, icon, `content/knowledge/**`;
  `experimental.serverActions.bodySizeLimit = "4mb"`.

### 8.3 Content sources
- **Listings API (rino_be):** `GET https://mmgapuw326.ap-south-1.awsapprunner.com/api/items?page=&limit=`
  (public, no auth for reads; response `{success,page,limit,total,count,data[]}`). Found in rino_frontend
  `src/services/httpServices.ts`. Stored in `.env.local` as `RINO_BE_API_URL` (…`/api`).
  - 229 items: 132 Spain, 94 UAE, 3 Argentina (skipped). **Permit field: `dld_permit_number`** — filled on 35/94 UAE.
  - **Not in rino_be:** permit QR, handover, payment plan, currency, area unit. Currency follows the website's rule
    (Spain → EUR, else AED). Size printed only if the unit is in the text ("91 m²"); bare numbers are never given a unit.
    `bedrooms` is free text ("1-2", "Studio", "3+maid") → stored as text. "From" only when `priceStarting` is true.
  - Only 6 Dubai listings have `title_ar`, none of them with a permit. Arabic headline fallback is built **only from
    listing fields** (type + area, e.g. "شقة في Dubai Land"); never translated. English titles are cut at the first "|".
  - Mapper `src/lib/listings/rino-be.ts`, job `src/jobs/sync-listings.ts` (`listings` in `JOBS`, `vercel.json` every 6 h
    at :30). Last run: 226 listings (132 Spain, 94 Dubai, 35 with permit).
  - Local folders (read only): `F:\website\rino properties\rino-properties` (= rinoinvestgroup/rino_frontend),
    `…\rino_admin` (= rinoinvestgroup/rino_admin). `…\rino property backend` is an **old copy without git** (missing
    endpoints the site uses) — don't trust it; the live API is the source of truth.
- **Knowledge files** `content/knowledge/`: `README.md`, `spain-business-formation.md`, `about-rino.md`,
  `spain-properties.md`, `dubai-properties.md`, `faqs.md`, `team-bios.md`. **All still TODO** (only owner-given facts:
  priority order, spain.rinoinvest.com, rinoproperties.com). Loader `src/lib/content/knowledge.ts`
  (`readKnowledge()`, `knowledgeBullets()`, `postReadyFacts()` — bullets with TODO are ignored).
- **Past posts:** table `content_examples`; UI at bottom of `/settings/brand` (add one with image upload/link, or paste
  several separated by `---`, remove). Actions in `src/app/(dash)/settings/brand/examples-actions.ts`. 0 saved so far.
  Note: removing a post doesn't delete its image file.
- **Brand defaults updated** (and saved row updated, approved): priorities 1) Spain Business Formation (spain.rinoinvest.com)
  2) Spain Properties 3) Dubai Properties 4) Rino Invest. Pillars: Spain business formation & Spain investment education 35,
  Spain properties 25, Dubai properties 20, Market insight 10, Team/company 10. CTA `cta.spainBusinessWebsite`.
- `tip-list` template ("3 things to know before opening a company in Spain") takes points only from
  `spain-business-formation.md` → "Post-ready facts"; currently placeholders (marked SAMPLE).

---

## 5. Database state (local `tick-db`)
- leads 4,967 · deals 6 · agents 28 · users 1 (admin) · listings_cache 226 · content_* 0 · content_examples 0.
- `settings`: `app` (alert rules), `brand` (defaults + new priorities/pillars/Spain link; WhatsApp/website/hashtags empty).

---

## 6. Known issues / decisions to remember
- Receptionist `lookup_listing` (`src/app/api/voice/tools/[tool]/route.ts`) sends `query/area/bedrooms…` params that
  rino_be ignores → `LISTINGS_API_URL` left empty on purpose. Better later: search `listings_cache` instead (Phase 6).
- Writing files from PowerShell 5.1 (`Get-Content -Raw`/`Set-Content`) corrupts UTF-8 (Arabic, ×, —). Use the editor
  tools or Node/`[IO.File]` with UTF-8 (no BOM).
- Don't import `server-only` in modules used by `scripts/` (tsx throws). Creative/storage modules note this in a comment.
- Satori: every element with children needs `display: flex`; no WebP (photos are converted to JPEG by `photos.ts`).
- The Next.js "N" dev button overlaps the sidebar sign-out button: dev-only.
- Sharp text rendering on Vercel Linux (fontconfig) is untested — verify in Phase 4 / 8.9.
- Git commits use the global identity the owner chose to keep. End commit messages with the co-author line used so far.

---

## 7. Waiting on the owner
1. **`ANTHROPIC_API_KEY` in `.env.local`** — needed for 8.4 (owner adds it himself; remind him).
2. Fill `content/knowledge/*.md` (at least 3 "Post-ready facts" in `spain-business-formation.md`), checked by the Spain team.
3. Add 10–20 past posts in Settings → Brand → Past posts.
4. Fill Brand profile: WhatsApp number, websites, hashtags.
5. Compliance: confirm permit rules (number + QR? QR position/size?) → tick "Confirmed by compliance". Spain team: check
   regulatory notes. Native Arabic check of creative wording.
6. Permit QR source: rino_be has no QR field — add one in rino_admin/rino_be (owner's decision) or compliance says number only.
7. Confirm area units for bare numbers (e.g. Dubai "1204" = sq ft?) — preferably store the unit in rino_be.
8. Phase 2 step 5 (teams) — boss confirmation. Then steps 6–10 (statuses, custom fields, sources/channels, re-sync, checks).
9. Later: Vercel Blob token (Phase 4), Meta/LinkedIn publishing access (Phase 5), approvers list, optional Canva/AI image/video keys.

---

## 8. Next step: 8.4 — The planner and writer (Claude)

From `docs/PHASE-8-CONTENT-STUDIO.md`:
1. Extend `src/lib/integrations/claude.ts` for structured JSON output (tool use / JSON schema) with retries and `zod`
   validation (zod 4 is installed). Check the current Anthropic docs/SDK first; default model is in `ANTHROPIC_MODEL`
   (`.env.example` has `claude-sonnet-5-5`) — confirm the model choice with the owner.
2. Build `src/lib/content/`:
   - `plan.ts`: next week's plan → `content_items` (status `draft`) with pillar, format, platforms, language, time, one-line
     brief. Inputs: brand profile (priorities + pillar targets + frequency + best times), listings (newest/best, Dubai and
     Spain), last 4 weeks of content + performance, an editable calendar file of dates (UAE National Day/Eid Al Etihad,
     Ramadan/Eid, Dubai events, Spanish holidays).
   - `write.ts`: captions per platform (Instagram/Facebook/LinkedIn tone), hashtags, CTA, on-image text, shot list for
     reels/stories. Languages from the brand profile. Arabic written natively and **flagged for a native check**.
     Use `content_examples` as style examples and `content/knowledge` as the only source of company facts.
   - `check.ts`: compliance checker → `content_items.compliance`: every number traced to listing data (rule 2), Dubai
     permit present (rule 3), regulatory notes (rule 5), banned words, caption limits (Instagram 2,200 chars / 30 hashtags,
     LinkedIn ~3,000), missing CTA. Blocking flags prevent approval.
   - Tracking code per item (e.g. `TK-2412-07`), UTM links (`utm_source=instagram&utm_medium=social&utm_campaign=<code>`),
     WhatsApp click-to-chat links with the code in the prefilled message.
   - "Revise" action: reviewer note → Claude rewrites only that item; keep history in `content_events`.
3. Test with real listings; show the owner 3 sample items as JSON and as text. Typecheck, lint, commit, STOP.

**Needed before/while doing 8.4:** `ANTHROPIC_API_KEY` (blocking for live tests); knowledge files and past posts improve
quality but are not blocking (use marked placeholders, never invented facts); owner's choice of Claude model; approvers.

After 8.4: 8.6 (Content tab: week calendar, queue, item view with phone previews, Approve/Request changes/Reject,
approve disabled on blocking flags or for the `content` role, works at 400 px) → 8.8 → 8.7 (dry run) → 8.9.

---

## 9. Where to look
- Briefs: `docs/PHASE-8-CONTENT-STUDIO.md` (Phase 8). Phases 1–7 are in the owner's original chat brief (summarised in §3).
- Schema: `src/db/schema.ts`. Roles: `src/lib/roles.ts`. Brand: `src/lib/brand.ts`, `/settings/brand`.
- Jobs: `src/jobs/index.ts`, `src/jobs/run.ts`. Creatives: `src/lib/creative/`. Listings: `src/lib/listings/rino-be.ts`.
- Rendered examples: `public/creatives/samples/`, `public/creatives/listings/` (gitignored, regenerate with the scripts).
