# Phase 8 — Content Studio + Rino branding for TICK

> Save this file as `docs/PHASE-8-CONTENT-STUDIO.md` in the TICK project.
> Then tell the agent: "Read docs/PHASE-8-CONTENT-STUDIO.md and start with 8.0."

You are continuing work on TICK (see CLAUDE.md for the project, my environment and the rules — they all still apply).
This phase adds an AI **Content Studio** to TICK and changes the look to **Rino Invest Group's brand colours**.

Goal: every week TICK plans and drafts Rino's social media content (posts, carousels, stories, reels), designs the
creatives with Rino branding using real company data, sends them to Marketing for approval, publishes approved items
to Instagram, Facebook and LinkedIn at the scheduled time, and learns from the results.
**Nothing is ever published without a human approving it.**

Work through the steps in order. At the end of each step: run `pnpm typecheck` and `pnpm lint`, show me what you
built and how you tested it, then STOP until I say continue. Ask me whenever you need a key, an ID, a URL or a decision.

---

## Extra rules for this phase

1. **Approval is mandatory.** The publisher may only publish items with status `approved` whose `approved_by` is set.
   There's no setting, flag or code path that skips approval, including for "test" posts on the live accounts.
2. **No invented facts.** Prices, sizes, bedrooms, handover dates, payment plans, yields and availability may only come
   from listing data or text I provide. Claude must not make up numbers. Build a checker that compares every number in a
   caption or creative against the source data and flags anything it can't trace.
3. **Dubai advertising permit (Trakheesi).** Any post about a specific Dubai property needs its DLD advertising permit
   number (and QR code where required) on the creative. If a Dubai listing post has no permit number, it is blocked from
   approval with a clear message. Make the rule configurable (field names, where the QR goes) and ask me to confirm the
   exact requirements with our compliance person before go-live.
4. **No fake people or fake property photos.** No AI-generated images that look like a specific real property, no made-up
   testimonials, reviews, quotes or "sold" claims. AI images are only for abstract backgrounds, textures, icons, maps or
   clearly illustrative lifestyle scenes. Real listings always use real listing photos.
5. **Spain rules change.** Spain ended its "golden visa" through property investment in 2025. Don't let Claude promote it.
   Put a "regulatory notes" text block in the brand profile (editable in Settings) that Claude must follow, pre-filled with
   this note, and tell me to have it checked by our Spain team. Also update the AI receptionist prompt in
   `src/lib/receptionist.ts`, which still mentions "Golden Visa": replace it with neutral wording ("Spain residency and
   investment questions") and show me the diff.
6. Keep secrets out of git and out of chat. New keys go in `.env.local` and `.env.example` (empty) only.
7. Don't break what already works: existing tabs, syncs, webhooks and the Phase 2 data must keep working. Don't run
   `pnpm db:seed` or `pnpm db:clear`. Use `pnpm db:push` for new tables only after showing me the schema changes.

---

## 8.0 — Safety net first

1. If the project isn't a git repo yet, run `git init`, make sure `.gitignore` excludes `.env.local`, and commit the
   current state as "Before Phase 8". Do all Phase 8 work on a branch `phase-8-content-studio`. (Local only: no push yet.)
2. Check where Phase 2 stands (teams set? statuses mapped?). If Phase 2 isn't finished, tell me what's left. Phase 8 can be
   built in parallel because it doesn't depend on Bitrix24 data, but I want to know.
STOP.

## 8.1 — Rino brand colours across TICK

1. Find Rino's real brand colours, logo and fonts. Look in this order and tell me what you found and where:
   - the live sites: https://rinoinvest.com and https://rinoproperties.com (read their CSS, Tailwind config or CSS variables,
     logo files, favicon, `theme-color` meta tag);
   - if I have them cloned locally, the repos `rinoinvestgroup/rinoinvestgroup` and `rinoinvestgroup/rino_frontend`
     (tailwind.config, globals.css). Ask me for their local paths, or ask whether you may clone them read-only with `gh`.
   - ask me for a brand guide, Canva brand kit or hex codes if the above isn't clear.
2. Propose a palette and show it to me as a small table: primary, secondary, accent, background, surface, text, muted,
   success/warning/danger, plus 6 chart series colours. Map each to TICK's existing CSS tokens in `src/app/globals.css`
   (`--bg`, `--panel`, `--accent`, `--c-meta`, `--c-properties`, `--c-spain`, …). Keep:
   - text contrast at WCAG AA (4.5:1 for body text) — check it and show me the ratios;
   - chart colours distinguishable from each other, including for colour-blind viewers;
   - Properties vs Spain team colours clearly different everywhere.
3. Ask me whether TICK should stay dark (command-centre look in Rino colours), switch to light, or offer both with a toggle.
4. After I approve: apply the tokens, add the Rino logo to the sidebar and login page, replace the favicon, set the page title
   to "TICK · Rino Invest Group", and use Rino's font if it's a web font we're allowed to use (via `next/font`).
   Don't hard-code colours in components; everything goes through the tokens.
5. Start `pnpm dev`, take screenshots of every tab at desktop width and at 400 px (Playwright if available), and show me.
STOP.

## 8.2 — Data model and brand profile

Add these tables to `src/db/schema.ts` (adjust names if you have a better structure, but explain why):

- `brand_profile` (single row, or use the `settings` table): voice and tone, words to use and avoid, content pillars with a
  target share each (e.g. listings 35%, market insight 20%, Spain investment education 15%, lifestyle/area guides 15%,
  team/behind the scenes 10%, company news 5%), languages per platform, posting frequency per platform and per format,
  best posting times, standard hashtags per platform, standard CTAs (WhatsApp number, website links), the regulatory notes
  from rule 5, and the Trakheesi settings from rule 3.
- `listings_cache`: id, source, market (dubai | spain), title, area, type, bedrooms, size, price + currency, status,
  handover, payment plan, photos (URLs), permit number, permit QR URL, listing URL, raw JSON, updated_at.
- `content_items`: id, plan_week, pillar, format (post | carousel | story | reel), platforms[], language, status
  (idea | draft | needs_review | changes_requested | approved | scheduled | publishing | published | failed | rejected),
  scheduled_at, listing_id (nullable), captions per platform (JSON), hashtags, CTA, tracking code (e.g. `TK-2412-07`),
  compliance results (JSON: numbers_checked, permit_ok, flags[]), created_by (ai | user id), approved_by, approved_at,
  reviewer notes, published platform IDs and URLs (JSON), error message, created/updated timestamps.
- `content_assets`: id, item_id, kind (image | video | thumbnail), role (slide 1, slide 2, story, cover…), width, height,
  storage URL (public), source (template | canva | ai_image | listing_photo | upload), prompt or template name, created_at.
- `content_metrics`: item_id, platform, date, impressions, reach, likes, comments, saves, shares, profile visits,
  link clicks, video views, plus leads attributed (see 8.8).
- `content_events`: audit log (who generated, edited, approved, rejected, published what and when).

Settings page: add a **Brand** section where the Head and Marketing can edit the brand profile.
Add a role `content` ("Content / Social media") to `src/lib/roles.ts` that can see the new Content tab but not Finance or
Settings. Marketing and Head can approve; `content` can draft and edit but **not approve**. Show me the schema diff, then
run `pnpm db:push`.
STOP.

## 8.3 — Company content sources

1. **Listings:** ask me for the rino_be listings API endpoint (memory: rino_be gets listings from the Bitrix24 property
   listing app and rino_admin can override them). Build `src/jobs/sync-listings.ts` that copies listings into
   `listings_cache` (both Dubai and Spain), keeps photos as URLs, and maps the permit number field (ask me which field).
   Add it to `JOBS` and to `vercel.json` (every 6 hours).
2. **Company knowledge:** a `content/knowledge/` folder of Markdown files (about Rino, services, areas we cover, FAQs,
   team bios we're allowed to publish) that Claude reads when writing. Create starter files with headings and TODOs and
   ask me to fill them; don't invent company facts.
3. **Past posts:** let me upload or paste 10–20 of our best past posts (caption + image) in the Brand section, stored as
   style examples for Claude.
4. **Performance:** read the existing `social_daily` table and, later, `content_metrics` (8.8).
STOP.

## 8.4 — The planner and writer (Claude)

Extend `src/lib/integrations/claude.ts` to support structured JSON output (tool use / JSON schema) with retries and
validation by `zod`. Then build `src/lib/content/`:

1. `plan.ts`: creates next week's plan. Input: brand profile, pillars and targets, posting frequency, current listings
   (newest and best first, Dubai and Spain), last 4 weeks of content and its performance, upcoming dates (UAE National
   Day, Ramadan/Eid, Dubai events, Spanish holidays — keep a simple editable calendar file). Output: a list of
   `content_items` in status `draft` with pillar, format, platforms, language, scheduled time and a one-line brief.
2. `write.ts`: for each item writes the captions per platform (Instagram, Facebook, LinkedIn tone differs), hashtags, CTA,
   on-image text (headline, sub-line, bullet facts) and, for reels/stories, a short shot list or slide script.
   Languages: from the brand profile (e.g. English + Arabic for Instagram, English for LinkedIn; Russian/Spanish when the
   audience calls for it). Arabic must be written natively, not word-for-word translated; flag it for a native check.
3. `check.ts`: the compliance checker: numbers vs listing data (rule 2), Trakheesi permit on Dubai listing posts
   (rule 3), regulatory notes (rule 5), banned words, caption length limits per platform (Instagram 2,200 characters,
   30 hashtags max; LinkedIn ~3,000), and missing CTA. Store results in `compliance`. Items with blocking flags can't be
   approved.
4. Every item gets a tracking code. CTAs use links with UTM tags (`utm_source=instagram&utm_medium=social&utm_campaign=<code>`)
   and WhatsApp click-to-chat links with a prefilled message containing the code (e.g. "Hi Rino, I saw TK-2412-07"),
   so leads can be matched back to the post (8.8).
5. A **"Revise"** action: the reviewer writes a note ("shorter, mention the payment plan, warmer tone") and Claude rewrites
   only that item, keeping the history.
Test with real listings and show me 3 sample items as JSON and as text.
STOP.

## 8.5 — Creatives (designs, carousels, stories, reels)

Build a provider system in `src/lib/creative/` so we can switch tools without rewriting code:

1. **Built-in renderer (default, no extra cost):** branded templates written in JSX and rendered to PNG with `next/og`
   (`ImageResponse`, Satori) or `@vercel/og`. Sizes: 1080×1350 (feed portrait), 1080×1080 (square), 1080×1920
   (story/reel cover), 1200×627 (LinkedIn). Templates to start with:
   - Listing hero (real photo full-bleed, area + headline, 3 key facts, price "from", permit number + QR for Dubai, logo)
   - Listing carousel (cover + 3–6 photo slides with one fact each + CTA slide)
   - Market insight (big number or chart + one-line takeaway + source line)
   - Quote / tip card (Spain investment education, buyer tips)
   - Story frame (photo + headline + "Message us on WhatsApp" sticker area)
   - Event/holiday greeting
   All templates use the Rino brand tokens from 8.1 and the Rino logo, support Arabic (right-to-left, an Arabic font that
   Satori can render — test it), and never cover the permit QR.
2. **Canva (optional):** if we connect Canva, support filling Rino's Canva brand templates through the Canva Connect API.
   Check Canva's current docs: the Autofill API needs a specific Canva plan (Enterprise at the time of writing). If we
   don't have it, tell me and keep the built-in renderer as default. Never require Canva for the system to work.
3. **AI images (optional, off by default):** provider interface for OpenAI's image model or Google's Imagen/Gemini image
   model, chosen by env vars (`IMAGE_PROVIDER=openai|google|none`, `OPENAI_API_KEY`, `GOOGLE_API_KEY`). Only for
   backgrounds, textures and illustrative scenes (rule 4). Prompts must include "no text, no logos, no specific real
   buildings". Store the prompt with the asset.
4. **Reels / video (optional):** provider interface for an API video renderer (e.g. Creatomate or Shotstack) that turns
   listing photos + on-screen text + music into a 9:16 video, and optional voice-over through ElevenLabs. Off until I add
   keys. Until then, reels are planned as "photo slideshow — produce manually" with the shot list from 8.4.
5. **Storage:** Instagram needs media at a public URL when publishing. Ask me: Vercel Blob or our AWS S3. Implement that
   one behind `src/lib/storage.ts`. Locally, assets can be served through the Cloudflare tunnel for testing.
Render 2 examples of every template with real listings (one English, one Arabic) and show me the PNGs.
STOP.

## 8.6 — Content tab (review and approval)

New tab **Content** (roles: head, marketing, content) between Marketing and Finance:

1. **Week calendar:** 7 columns, each item as a card (thumbnail, platform icons, format, language, status colour, time).
   Drag to reschedule. Filter by platform, status, pillar, team (Dubai/Spain).
2. **Queue:** list of items waiting for review, newest first, with compliance flags visible.
3. **Item view:** a phone-frame preview per platform (Instagram feed, Instagram story, Facebook, LinkedIn), the captions
   (editable), hashtags, slides (reorder, replace image, re-render), compliance panel, history, and buttons:
   **Approve**, **Request changes** (note → Claude revises), **Reject**, **Duplicate**, **Schedule / reschedule**.
   Approve is disabled while there are blocking compliance flags or when the user's role can't approve.
4. **Generate buttons:** "Plan next week", "Draft from this listing" (pick a listing → item), "New item from my idea"
   (free text brief → Claude drafts).
5. **Notifications:** when a weekly plan is ready, notify the approvers (existing `sendAlert` → email and Bitrix24).
   Optional: WhatsApp message through Gupshup with a link to the queue (ask me).
6. Match the dashboard style and Rino colours. Works at 400 px wide (approve from a phone).
STOP.

## 8.7 — Publishing

1. `src/lib/publish/` with one module per platform:
   - **Instagram** (Graph API, professional account linked to our Page): single image, carousel (up to 10), story
     (`media_type=STORIES`), reel (`media_type=REELS`, video URL). Two steps: create container → poll status → publish.
     Respect the publishing rate limit (check the current limit in Meta's docs and store it as a constant) and check it via
     the `content_publishing_limit` endpoint before publishing.
   - **Facebook Page**: photo, multi-photo post, video.
   - **LinkedIn company page**: Posts API with image upload (Images API) and multi-image posts; needs `w_organization_social`.
   - Optional **Ayrshare** (or similar) provider as an alternative to direct APIs. Ask me before adding.
   Check each API's current documentation before writing code, and note the doc links in comments.
2. Job `publish` runs every 5 minutes (add to `JOBS` and `vercel.json`): takes items with status `approved` or `scheduled`
   whose time has come, sets `publishing`, publishes to each platform, stores IDs and permalinks, sets `published` or
   `failed` with the error, and raises an alert on failure (existing alerts system). Never double-publish: lock per item
   and make retries idempotent.
3. New env vars: `META_PAGE_ACCESS_TOKEN` (or reuse the system user token if it has `instagram_content_publish`,
   `pages_manage_posts`), `LINKEDIN_ORG_ID`, `LINKEDIN_ACCESS_TOKEN` with posting scope, storage keys. Tell me exactly
   which permissions to request in Meta and LinkedIn and that Meta App Review may be needed.
4. **Test safely:** add a "dry run" mode that does every step except the final publish call, and test against a test
   Instagram account and LinkedIn test page first if we have them (ask me). Only publish to the real Rino accounts after
   I say so.
STOP.

## 8.8 — Results and learning

1. Job `content-metrics` (daily): pulls per-post insights from Instagram, Facebook and LinkedIn for posts from the last
   30 days into `content_metrics`.
2. Lead attribution: when a Bitrix24 lead or WhatsApp message contains a tracking code (`TK-…`) or a UTM campaign
   matching an item, link it to that item. Show "leads from this post" on the item and in the Content tab.
3. A **Content performance** section in the Content tab (and a small card on Marketing): best posts by reach, saves,
   leads; results by pillar, format, language, posting time.
4. Feed the top and bottom performers of the last 4 weeks into `plan.ts`, so next week's plan does more of what worked.
   Show me the plan's reasoning in plain words ("More carousels: they got 2× the saves of single images").
STOP.

## 8.9 — Automation schedule and final checks

1. Schedules (in `vercel.json`, Dubai time; convert to UTC):
   - Monday 07:00 — plan and draft next week, render creatives, notify approvers.
   - Every 5 min — publish due items.
   - Every 6 h — sync listings.
   - Daily 03:00 — content metrics.
   Tell me again which of these need the Vercel Pro plan.
2. Update README.md (Content Studio section, new env vars, how to approve, how to add templates) and CLAUDE.md
   (Phase 8 done, new rules), and add `docs/CONTENT-STUDIO.md` for the marketing team: a one-page guide in plain words.
3. Run `pnpm typecheck`, `pnpm lint`, `pnpm build`. Do a full dry run: plan → draft → render → approve → dry-run publish,
   and show me screenshots of each step.
4. Commit on the branch with a clear message and ask me whether to merge into main.
STOP.

---

### What I'll prepare for you (ask me for these when you need them)
- Rino brand guide / Canva brand kit / hex codes and logo files (SVG preferred)
- 10–20 best past posts
- Posting frequency per platform, languages per platform, who approves
- rino_be listings endpoint and the permit number field
- Meta: Page ID, Instagram account ID, a system user token with publishing permissions
- LinkedIn: organisation ID and a token with posting permission
- Choice of storage (Vercel Blob or AWS S3) and whether we use Canva, an image model and a video tool
