# TICK — Scope reset: Social Media Automation

> Save as `docs/SCOPE-RESET.md` in the project, then tell the agent:
> "Read docs/SCOPE-RESET.md and start with Step 0."

## 1. New goal (this replaces every earlier phase plan)

TICK is now **one thing only: Rino Invest Group's social media content and posting tool.**

It must:
1. **Suggest content automatically.** Every week it proposes what to post, using our listings, company knowledge,
   management's priorities, key dates and what performed well before.
2. **Create the content.** Captions per platform (AI), branded images and carousels, stories, and short videos/reels,
   or the team uploads its own photos and videos.
3. **Schedule and publish** posts, carousels, stories and reels/shorts to **Instagram, Facebook, LinkedIn,
   YouTube and TikTok** at the best times, from one calendar.
4. **Require one human approval** before anything goes live.
5. Show **simple results** per post, so the next week's suggestions get better.

Everything else (lead dashboard, Bitrix24 pipeline, AI receptionist, WhatsApp, sales, finance, ad spend, alerts
about leads) is **out of scope**. The users are one web developer (me) and one operations person, so the tool must be
simple enough to run in about 10 minutes a week, mostly from a phone.

Management's content priority order (already in Settings → Brand):
1) Spain Business Formation (spain.rinoinvest.com) 2) Spain Properties 3) Dubai Properties 4) Rino Invest.

## 2. Rules that still apply

- **Approval is mandatory.** Only items with status `approved` and `approved_by` set may publish. No bypass,
  including "test" posts on live accounts.
- **No invented facts.** Prices, sizes, dates, timelines and availability come only from listing data or
  `content/knowledge/` (with source). Keep the compliance checker.
- **Dubai property posts** need the DLD permit number (only listings with `dld_permit_number`); keep the permit block.
- **No fake property photos, people, testimonials or "sold" claims.** AI images only for abstract or illustrative
  backgrounds. Real listings use real photos.
- **Spain:** never promote the property "golden visa" (ended in 2025).
- Never commit secrets; new keys go in `.env.local` + `.env.example` (empty). Don't upgrade `next` (16.4.x) or
  `postgres` (3.x). Run `pnpm typecheck` and `pnpm lint` after every step.
- Plain, short language with me. Tell me exactly where to click in third-party dashboards.
- **Don't drop database tables or delete data without asking me first.**

## 3. Keep, remove, build

**Keep and reuse** (already built and tested):
login and sessions, Rino brand theme, Settings → Brand (voice, priorities, pillars, hashtags, CTAs, regulatory notes,
permit settings), listings sync from rino_be, `content/knowledge/`, past-post examples, the Claude planner, writer and
compliance checker, the creative renderer (EN/AR templates), storage (local now, Vercel Blob when online),
`content_*` tables.

**Remove from the app** (code, routes, nav items, cron entries, env vars, docs):
Overview, Receptionist, Sales, Marketing and Finance tabs; Bitrix24 lead/deal sync and webhook; voice/receptionist
webhooks and tools; WhatsApp webhook; ad spend sync; lead alert rules; finance export; demo seed of leads/calls.
Exception: keep the small **Bitrix24 "notify me" helper** only if it's the simplest way to send me the weekly
"ready for approval" message; otherwise use email (Resend). Propose which.

**Build new** (Steps 2–8 below): connected accounts for 5 platforms, media library and uploads, post composer,
ideas and weekly plan, calendar, approval queue, video/reels, publishing, simple results.

## 4. Steps

Work in order. **Stop only at the checkpoints marked ⛔**; between them, keep going and just tell me what you did.
If something needs a key or a decision from me, ask, continue with what doesn't need it, and list what's waiting.

### Step 0 — Backup and plan ⛔
1. Commit the current state and create a git tag `v0-command-centre` so nothing is lost.
   Work on a new branch `social-tool`.
2. Show me a short table: every module/route/table, with Keep / Remove / Change.
3. The leads, deals, calls and agents tables hold real customer data we no longer need. Recommend whether to drop them
   (I lean yes, for privacy) and wait for my answer.
4. Platform research. Check the **current official docs** (not memory) for each platform and give me a table:
   which formats can be published by API (post, carousel, story, reel/short, video), required account type,
   approvals/app review needed, known limits (e.g. TikTok unaudited apps posting only privately, YouTube unverified
   API projects uploading only as private, LinkedIn organisation posting needing Community Management API access,
   Instagram/Facebook story and reel support).
5. Recommend **one** publishing approach and wait for my choice:
   - **A. A unified posting API** (e.g. Ayrshare or a similar service): one integration for all 5 platforms,
     their already-approved apps, faster to go live; monthly fee. Compare 2–3 providers on supported formats per
     platform (especially stories and TikTok), price, and limits.
   - **B. Direct APIs** per platform: no monthly fee, but 5 integrations and 5 app reviews (weeks).
   Either way, build it behind one interface `src/lib/publish/` so we can switch later.

### Step 1 — Strip down and new navigation
Remove what Step 0 marked Remove. New navigation (role-filtered):
**Calendar · Ideas · Create · Approvals · Library · Results · Settings**.
Roles: `admin` (everything), `approver` (approve + everything except users/connections), `editor` (create and edit,
cannot approve). Migrate the existing admin user to `admin`. App home = Approvals if anything is waiting,
otherwise Calendar. Keep the Rino brand theme; make every page work well at 400 px wide.

### Step 2 — Connected accounts and media library
1. **Settings → Accounts:** connect/disconnect each platform (via the approach chosen in Step 0), show status,
   account name, token expiry, and a "Test connection" button. Never show tokens.
2. **Library:** upload photos and videos (drag and drop, phone camera upload), see listing photos from rino_be,
   see rendered creatives. Store file type, size, dimensions, duration, aspect ratio. Validate against each platform's
   rules (formats, max size, duration, aspect ratio) and say clearly what will be cropped or rejected.

### Step 3 — Create (the post composer) ⛔
One screen to make any item:
1. Choose **format**: post, carousel, story, reel/short, long video (YouTube).
2. Choose **platforms**; show only platforms that support that format.
3. Choose **media**: upload, pick from Library, pick a listing (uses its real photos), or render a branded template.
4. **AI captions:** one click writes a caption per platform (Instagram, Facebook, LinkedIn, TikTok, YouTube
   title + description + tags), in the languages set in Brand, with hashtags, CTA and tracking links; editable.
   Arabic flagged "needs native check".
5. Live **previews** per platform (phone frames), the compliance panel, and a schedule time with a
   **"Best time"** suggestion per platform (from Brand settings; later from results).
6. Save as draft or **Send for approval**.
⛔ Show me 3 real items made with the composer (one Spain business, one Spain listing, one Dubai listing with permit).

### Step 4 — Ideas (automatic suggestions)
1. **Weekly auto-plan** (Monday 07:00 Dubai): Claude proposes the coming week (default: Instagram 4 posts +
   3 stories + 1 reel, Facebook 3 posts, LinkedIn 2 posts, TikTok 2 reels, YouTube 1 short. All editable in
   Settings → Brand) following the priority order and pillars, new listings, a dates calendar
   (UAE and Spanish holidays, Ramadan/Eid, Dubai events, editable file) and last month's results.
   Each suggestion = format, platforms, pillar, hook, brief, why ("new Marbella listing", "Eid Al Etihad"), and
   proposed media. It fills the calendar as **drafts** with captions and media ready.
2. **Ideas page:** "Suggest 10 ideas" button (optionally with a topic, e.g. "Spain company setup"), each idea with
   one-click **Create draft**. Ideas I dismiss are remembered so they aren't repeated.
3. Notify me when the weekly plan is ready (method from Step 0).

### Step 5 — Calendar and approvals
1. **Calendar:** month and week views, every item as a chip (platform icons, format, status colour, thumbnail),
   drag to reschedule, filter by platform/status/pillar, gaps highlighted ("no LinkedIn post this week").
2. **Approvals:** a phone-first queue. Each card: previews, captions per platform, compliance flags, time.
   Buttons: **Approve**, **Fix** (I type a note → Claude rewrites only that item, history kept), **Reschedule**,
   **Skip**. "Approve all clean items" for items with no flags. Approve is disabled on blocking flags and for editors.

### Step 6 — Reels, shorts and stories video ⛔
1. Uploaded videos: trim start/end, choose cover frame, add caption text, check platform limits.
2. **Auto-made reels from listing photos and Spain-business tips:** 9:16, 15–30 s, Rino brand, text overlays,
   logo end card, royalty-free music option. Recommend the simplest reliable way to render video (a video API such as
   Creatomate or Shotstack vs. rendering with FFmpeg ourselves), considering that TICK will run on Vercel. Ask me
   before adding a paid service. Optional AI voice-over (ElevenLabs) off by default.
⛔ Show me 2 rendered reels.

### Step 7 — Publishing ⛔
1. Job runs every 5 minutes: publishes approved items whose time has come, to each selected platform, stores
   post IDs and links, marks `published` or `failed` (with a clear reason and a "Retry" button), and notifies me on
   failure. Never double-post (lock per item and platform; idempotent retries).
2. **Dry-run mode** on by default: does everything except the final publish call. Per-platform switch
   "Live" that only I (admin) can turn on, after a successful test post to a test/private account where possible.
3. Respect each platform's rate limits; queue and retry when limited.
⛔ Show me a dry run of a full week, then walk me through connecting each platform and turning it live one by one.

### Step 8 — Results (simple)
Daily job pulls per-post reach/views, likes, comments, shares, saves and link clicks where each API allows.
**Results** page: best posts this month, results by platform, format, pillar and posting time; this feeds Step 4's
plan and the "Best time" suggestion. Keep it to one page.

### Step 9 — Put it online ⛔
Walk me through: GitHub (private repo `rinoinvestgroup/tick`), Vercel project, production Postgres (Neon via Vercel),
Vercel Blob for media, environment variables, cron schedules (tell me if Vercel Pro is required), domain
(e.g. `social.rinoinvest.com` — confirm with me), admin login. Verify the creative renderer (fonts/Arabic) works on
Vercel. Update README.md, CLAUDE.md and write `docs/HOW-TO-USE.md`: a one-page guide for the operations person.
⛔ Final check with screenshots of every page at desktop and phone width.

## 5. Definition of done
- Monday morning I get a message; in about 10 minutes on my phone I review and approve the week.
- Approved items go out automatically on all connected platforms at the planned times; failures alert me.
- I can also create any one-off post, story or reel in under 3 minutes from my phone.
- The Ideas page always has fresh, on-brand suggestions in management's priority order.
- Nothing publishes without approval; no invented facts; Dubai posts always carry the permit number.
