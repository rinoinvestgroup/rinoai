import {
  pgTable, text, integer, bigint, timestamp, boolean, numeric, serial, date, jsonb, primaryKey, uniqueIndex, index,
} from "drizzle-orm/pg-core";

/** People who can sign in to TICK. */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // admin | approver | editor (see src/lib/roles.ts)
  role: text("role").notNull().default("editor"),
  team: text("team"), // unused since the scope reset
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** UNUSED since the scope reset (kept by the owner's choice, 2026-12-08). Ad spend per campaign per day (Meta, LinkedIn). */
export const adSpendDaily = pgTable("ad_spend_daily", {
  day: date("day").notNull(),
  platform: text("platform").notNull(), // meta | linkedin
  campaignId: text("campaign_id").notNull(),
  campaignName: text("campaign_name"),
  team: text("team"),
  spendAed: numeric("spend_aed").notNull().default("0"),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  platformLeads: integer("platform_leads").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.platform, t.campaignId] })]);

/** UNUSED since the scope reset. Social accounts per day. */
export const socialDaily = pgTable("social_daily", {
  day: date("day").notNull(),
  platform: text("platform").notNull(), // instagram | facebook | linkedin | whatsapp
  followers: integer("followers"),
  reach: integer("reach"),
  dmsIn: integer("dms_in").notNull().default(0),
  dmsAiAnswered: integer("dms_ai_answered").notNull().default(0),
  dmsHumanAnswered: integer("dms_human_answered").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.platform] })]);

/** UNUSED since the scope reset. Alerts raised by the old alerts job. */
export const alerts = pgTable("alerts", {
  id: serial("id").primaryKey(),
  rule: text("rule").notNull(),
  entityKey: text("entity_key").notNull(),
  severity: text("severity").notNull().default("warning"), // info | warning | critical
  message: text("message").notNull(),
  firedAt: timestamp("fired_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  notified: boolean("notified").notNull().default(false),
}, (t) => [uniqueIndex("alerts_rule_entity_idx").on(t.rule, t.entityKey)]);

/** Log of every sync job run. */
export const syncRuns = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").notNull().default("running"), // running | ok | error | skipped
  rows: integer("rows").notNull().default(0),
  message: text("message"),
}, (t) => [index("sync_runs_job_idx").on(t.job, t.startedAt)]);

/** Key/value settings editable in the Settings page. Keys: "app" (alert rules), "brand" (Content Studio brand profile). */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/* ───────────── Phase 8 · Content Studio ───────────── */

/** Copy of company listings (rino_be), refreshed by the listings sync. The only allowed source of property facts. */
export const listingsCache = pgTable("listings_cache", {
  id: text("id").primaryKey(), // `${source}:${sourceId}`
  source: text("source").notNull(), // rino_be | manual | sample
  market: text("market").notNull(), // dubai | spain
  title: text("title").notNull(),
  titleAr: text("title_ar"), // Arabic title as written in rino_be (empty for most listings)
  area: text("area"),
  type: text("type"), // apartment | villa | townhouse | penthouse | plot | office …
  bedrooms: text("bedrooms"), // as written by the source: "2", "1-2", "Studio", "3+maid"
  sizeText: text("size_text"), // as written by the source: "91 m²", "1204" (unit often missing)
  sizeSqft: numeric("size_sqft"), // only when the source states the unit
  sizeSqm: numeric("size_sqm"),
  price: numeric("price"),
  currency: text("currency"), // AED | EUR
  status: text("status"), // available | reserved | sold | off_plan …
  handover: text("handover"), // e.g. "Q4 2027" (text: comes as written by the source)
  paymentPlan: text("payment_plan"),
  photos: jsonb("photos").$type<string[]>().notNull().default([]),
  permitNumber: text("permit_number"), // Dubai DLD advertising permit (Trakheesi)
  permitQrUrl: text("permit_qr_url"),
  listingUrl: text("listing_url"),
  raw: jsonb("raw"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("listings_market_idx").on(t.market, t.updatedAt)]);

export type ComplianceResult = {
  checkedAt: string;
  numbersChecked: { value: string; where: string; traced: boolean; source?: string }[];
  permitOk: boolean | null; // null = not a Dubai listing post
  flags: { code: string; message: string; blocking: boolean }[];
};

/** One planned/drafted/published piece of content (a post, carousel, story or reel). */
export const contentItems = pgTable("content_items", {
  id: serial("id").primaryKey(),
  planWeek: date("plan_week"), // Monday of the week it belongs to
  pillar: text("pillar"),
  format: text("format").notNull().default("post"), // post | carousel | story | reel
  platforms: text("platforms").array().notNull().default([]), // instagram | facebook | linkedin
  language: text("language").notNull().default("en"),
  // idea | draft | needs_review | changes_requested | approved | scheduled | publishing | published | failed | rejected
  status: text("status").notNull().default("idea"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  listingId: text("listing_id"),
  brief: text("brief"),
  hook: text("hook"), // first line / opening idea, written with the captions
  why: text("why"), // why the planner picked it ("New Dubai listing", "Eid Al Etihad on 2 Dec")
  captions: jsonb("captions").$type<Record<string, string>>().notNull().default({}), // per platform
  // Text and template for the image. Facts here come only from listing data or content/knowledge (rule 2).
  onImage: jsonb("on_image").$type<{
    template?: string; size?: string; headline?: string; subline?: string; facts?: string[];
    bigNumber?: string; source?: string; kind?: string;
    // Composer: "listing" photos without branding (not for Dubai), or the team's own Library files
    media?: "template" | "listing-photos" | "library" | "auto-reel"; mediaIds?: number[]; // auto-reel: video made in Step 6
    // Fill this Canva brand template instead of the built-in renderer (Settings → Canva)
    canvaTemplateId?: string; canvaTemplateTitle?: string;
  }>(),
  hashtags: jsonb("hashtags").$type<Record<string, string[]>>().notNull().default({}),
  cta: text("cta"),
  trackingCode: text("tracking_code").unique(), // e.g. TK-2412-07
  compliance: jsonb("compliance").$type<ComplianceResult>(),
  createdBy: text("created_by").notNull().default("ai"), // "ai" or a user id
  approvedBy: integer("approved_by"), // users.id: publisher requires this AND status approved/scheduled
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  reviewerNotes: text("reviewer_notes"),
  published: jsonb("published").$type<Record<string, { id: string; url?: string; at: string }>>().notNull().default({}),
  error: text("error"),
  // Who wrote the captions: "openrouter:anthropic/claude-sonnet-5.5", "anthropic:claude-haiku-5-5", "template" or "edited"
  writtenBy: text("written_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  index("content_status_idx").on(t.status, t.scheduledAt),
  index("content_week_idx").on(t.planWeek),
]);

/** Images and videos that belong to a content item. */
export const contentAssets = pgTable("content_assets", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").notNull().references(() => contentItems.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("image"), // image | video | thumbnail
  role: text("role"), // slide-1, slide-2, story, cover …
  position: integer("position").notNull().default(0),
  width: integer("width"),
  height: integer("height"),
  url: text("url").notNull(), // public storage URL
  source: text("source").notNull(), // template | canva | ai_image | listing_photo | upload
  prompt: text("prompt"), // template name, or the AI image prompt
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("content_assets_item_idx").on(t.itemId, t.position)]);

/** Per-post results per platform per day. */
export const contentMetrics = pgTable("content_metrics", {
  itemId: integer("item_id").notNull().references(() => contentItems.id, { onDelete: "cascade" }),
  platform: text("platform").notNull(),
  day: date("day").notNull(),
  impressions: integer("impressions").notNull().default(0),
  reach: integer("reach").notNull().default(0),
  likes: integer("likes").notNull().default(0),
  comments: integer("comments").notNull().default(0),
  saves: integer("saves").notNull().default(0),
  shares: integer("shares").notNull().default(0),
  profileVisits: integer("profile_visits").notNull().default(0),
  linkClicks: integer("link_clicks").notNull().default(0),
  videoViews: integer("video_views").notNull().default(0),
  leads: integer("leads").notNull().default(0), // leads attributed by tracking code / UTM (8.8)
}, (t) => [primaryKey({ columns: [t.itemId, t.platform, t.day] })]);

/** Library: photos, videos and documents the team uploads (listing photos and rendered creatives are read from their own tables). */
export const media = pgTable("media", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // image | video | document
  source: text("source").notNull().default("upload"), // upload
  url: text("url").notNull(), // public URL (Vercel Blob or /creatives/library/… locally)
  pathname: text("pathname"),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  width: integer("width"),
  height: integer("height"),
  durationSec: numeric("duration_sec"),
  aspect: numeric("aspect"), // width / height
  title: text("title"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("media_created_idx").on(t.createdAt)]);

/** Past posts the team picked as style examples for Claude (Settings → Brand → Past posts). */
export const contentExamples = pgTable("content_examples", {
  id: serial("id").primaryKey(),
  platform: text("platform").notNull(), // instagram | facebook | linkedin
  caption: text("caption").notNull(),
  imageUrl: text("image_url"), // uploaded image (storage.ts) or a link to the post's image
  postUrl: text("post_url"),
  postedOn: date("posted_on"),
  notes: text("notes"), // why it worked, what to copy
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Audit log: who generated, edited, approved, rejected or published what and when. */
export const contentEvents = pgTable("content_events", {
  id: serial("id").primaryKey(),
  itemId: integer("item_id").references(() => contentItems.id, { onDelete: "set null" }),
  actor: text("actor").notNull(), // "ai", "system" or a user id
  action: text("action").notNull(), // generated | edited | revised | submitted | approved | changes_requested | rejected | scheduled | published | failed
  detail: jsonb("detail"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("content_events_item_idx").on(t.itemId, t.at)]);

/** Every AI call (any provider), for the cost estimate in Settings → AI. Never stores prompts or keys. */
export const aiCalls = pgTable("ai_calls", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  provider: text("provider").notNull(), // openrouter | anthropic | gemini
  model: text("model").notNull(),
  task: text("task").notNull(), // captions | ideas | test
  ok: boolean("ok").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  costUsd: numeric("cost_usd"), // reported by OpenRouter, or estimated from list prices
  ms: integer("ms"),
  error: text("error"),
}, (t) => [index("ai_calls_at_idx").on(t.at)]);

/** Every Canva Connect job (autofill, export, upload), for credits used this month in Settings → Canva. */
export const canvaJobs = pgTable("canva_jobs", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  kind: text("kind").notNull(), // autofill | export | upload | test
  templateId: text("template_id"),
  designId: text("design_id"),
  designUrl: text("design_url"), // "edit in Canva" link
  itemId: integer("item_id"),
  pages: integer("pages"),
  credits: integer("credits").notNull().default(0), // autofill: 10 per page (US$0.01 each)
  ok: boolean("ok").notNull(),
  ms: integer("ms"),
  error: text("error"),
}, (t) => [index("canva_jobs_at_idx").on(t.at)]);

/** Messages for the team ("week ready for approval", failures). Emailed when Resend is set up, always shown on the Dashboard. */
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  link: text("link"),
  emailed: boolean("emailed").notNull().default(false),
  readAt: timestamp("read_at", { withTimezone: true }),
}, (t) => [index("notifications_at_idx").on(t.at)]);

/** Content ideas (Ideas page). Dismissed ideas are kept so they aren't suggested again. */
export const ideas = pgTable("ideas", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(), // de-duplication key, e.g. "listing:rino_be:123" or "date:2026-12-25"
  title: text("title").notNull(),
  brief: text("brief").notNull(),
  why: text("why").notNull(), // "New Marbella listing", "Christmas", "No LinkedIn post this week"
  kind: text("kind").notNull(), // spain-business | spain-property | dubai-property | insight | company | date
  format: text("format").notNull(),
  platforms: text("platforms").array().notNull().default([]),
  pillar: text("pillar"),
  listingId: text("listing_id"),
  source: text("source").notNull(), // "rules" or the AI model
  status: text("status").notNull().default("new"), // new | used | dismissed
  itemId: integer("item_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
