# Step 0 — Backup and plan (2026-12-08)

Backup: tag `v0-command-centre` (commit 80aa5ca), new work on branch `social-tool`.

## 1. Keep / Remove / Change

| Area | Item | Decision |
|---|---|---|
| Pages | Overview, Receptionist, Sales, Marketing, Finance | **Remove** |
| Pages | Content (placeholder) | **Change** → becomes Approvals |
| Pages | Settings | **Change** → Brand, Accounts, Users (drop alert rules, agents, Bitrix/Meta-ads connections, webhook list) |
| Pages | Settings → Brand (incl. Past posts) | **Keep** |
| Pages | Login | **Keep** |
| Pages | — | **Build**: Calendar, Ideas, Create, Approvals, Library, Results, Settings → Accounts |
| API | auth/login, auth/logout | **Keep** |
| API | creative/preview | **Keep** |
| API | cron/[job] | **Keep** (jobs list changes) |
| API | export/finance | **Remove** |
| API | webhooks/bitrix, webhooks/meta (lead ads), webhooks/voice, webhooks/whatsapp, voice/tools | **Remove** |
| Jobs | listings, content-week | **Keep** (content-week grows into the weekly auto-plan) |
| Jobs | bitrix, bitrix-full, ads, social, alerts | **Remove** |
| Jobs | — | **Build**: publish (every 5 min), results (daily) |
| Lib | auth, session, roles, env, secret, storage, brand, settings | **Keep**; roles **Change** → admin / approver / editor |
| Lib | content/* (plan, write, check, render, tracking, week, knowledge) | **Keep** |
| Lib | creative/* (renderer, EN/AR templates, fonts) | **Keep**; video.ts **Change** in Step 6 |
| Lib | listings/* (rino_be sync) | **Keep** |
| Lib | integrations/claude | **Keep** |
| Lib | integrations/notify | **Change** → email only (Resend) |
| Lib | integrations/bitrix, gupshup, linkedin (ads), meta (ads/leads) | **Remove** |
| Lib | metrics, period, phone, format, receptionist, voice | **Remove** (format/period only if unused) |
| Components | Alerts, FlowMap, NoData, charts/* | **Remove** (keep one small chart helper for Results if useful) |
| Components | Nav, PageHead | **Keep** |
| Scripts | seed (demo leads/calls), clear-data | **Remove** |
| Scripts | create-user, run-job, render-*, content-preview | **Keep** |
| Docs | AI-RECEPTIONIST.md | **Remove** |
| Docs | PHASE-8-CONTENT-STUDIO.md, TICK-HANDOFF.md, HANDOVER.md | **Change** (mark superseded by SCOPE-RESET.md) |
| Env | BITRIX_*, META_AD/LEADS vars, LINKEDIN_AD/SPEND vars, RETELL, TRANSFER_*, LISTINGS_API_URL, GUPSHUP_*, WHATSAPP_AI_ENABLED, SPAIN_CAMPAIGN_PATTERN, ALERT_BITRIX_USER_IDS | **Remove** |
| Tables | users | **Keep** (roles migrate to admin/approver/editor) |
| Tables | settings | **Keep** (`brand`); the `app` key (lead alert rules) removed |
| Tables | listings_cache, content_items, content_assets, content_metrics, content_events, content_examples, sync_runs | **Keep** |
| Tables | leads (~4,967), deals (6), calls, agents (28), dm_messages | **Drop?** — owner decides (recommendation: yes) |
| Tables | ad_spend_daily, social_daily, alerts | **Drop?** — no customer data; recommendation: yes |

## 2. Platform research (official docs, read 2026-12-08)

| Platform | By API | Account / access | Key limits |
|---|---|---|---|
| Instagram | image (JPEG only), carousel (up to 20, mixed), reel, story (image/video) | Professional (Business/Creator) account; no Facebook Page needed with Instagram Login. **Standard Access is enough for our own account** — no App Review | media must be at a public URL; 100 posts/24 h (another section of the page says 50); no shopping tags/filters |
| Facebook Page | photo, link/text, video, **reel** (3–90 s, 9:16), **story** (photo ≤10 MB, video ≤60 s) | Page role with create-content; `pages_manage_posts` etc. | 30 API reels/24 h; a story's media can't be reused from a published post |
| LinkedIn page | text, image, multi-image (2–20), video (3 s–30 min), document/PDF, article. **No stories, no organic carousel** | Community Management API: vetted product, development tier then standard tier (screencast + test login); poster must be page Admin/Content admin | dev-tier call limits; API version 202601 sunsets 15 Jan 2027 |
| YouTube | video upload; a Short = vertical video up to 3 min (no separate endpoint). No community posts/stories by API | OAuth `youtube.upload` | 100 uploads/day per project. Current upload guide: unverified projects are **not** restricted to private (older rule no longer stated) |
| TikTok | video (Direct Post or to drafts), photo carousel up to 35 | App + Content Posting API + audit | **Unaudited apps: private only, max 5 users/day.** Policy says a tool "to help upload contents to the account(s) you or your team manages" is **not acceptable** → our own direct app would likely fail the audit. ~15 posts/day per creator |

## 3. Publishing approach

| | A. Unified API (recommended) | B. Direct APIs |
|---|---|---|
| Integrations | 1 | 5 |
| App reviews | none on our side (provider's apps) | Meta (light for own account), LinkedIn (vetted program), TikTok (audit we'd likely fail), Google |
| Time to live | days | weeks to months; TikTok possibly never |
| Cost | monthly fee | free |

Providers compared (official sites, 2026-12-08):

| Provider | Price (1 brand) | IG story/reel | FB reel/story | LinkedIn page | YouTube Shorts | TikTok |
|---|---|---|---|---|---|---|
| **Upload-Post** | $24/mo ($16/mo yearly), unlimited uploads, 5 profiles | yes / yes | yes / yes (video) | video (others not verified) | yes, privacy setting | direct post or drafts, photos |
| Zernio (was Late) | usage: ~$18/mo for 5 accounts | yes / yes | not verified | not verified | not verified | video; drafts for non-public |
| Ayrshare | $149/mo (webhooks from $299) | yes (carousel ≤10) / yes | yes / yes | yes (docs, multi-image, video) | yes | video or ≤35 photos, drafts |

Not verifiable on any provider site: whether they post through their own already-approved apps for every network.
Recommendation: **A with Upload-Post** behind `src/lib/publish/` (switchable to Ayrshare later). Try it on the free plan first
(10 uploads, no TikTok) with test posts, then Basic.

## 4. Notifications
Recommendation: **email via Resend** (sign up, API key; sending from `onboarding@resend.dev` to your own address works before domain setup).
Bitrix24 is removed entirely.
