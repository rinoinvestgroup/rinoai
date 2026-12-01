import {
  pgTable, text, integer, timestamp, boolean, numeric, serial, date, jsonb, primaryKey, uniqueIndex, index,
} from "drizzle-orm/pg-core";

/** People who can sign in to TICK. */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // head | marketing | accountant | sales_head | team_head | content
  role: text("role").notNull().default("sales_head"),
  team: text("team"), // properties | spain (for team heads)
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Sales agents, mirrored from Bitrix24 users. Team is set in Settings. */
export const agents = pgTable("agents", {
  id: serial("id").primaryKey(),
  bitrixUserId: integer("bitrix_user_id").notNull().unique(),
  name: text("name").notNull(),
  email: text("email"),
  team: text("team"), // properties | spain | null (not in sales)
  isHead: boolean("is_head").notNull().default(false),
  active: boolean("active").notNull().default(true),
});

/** Leads, mirrored from Bitrix24. */
export const leads = pgTable("leads", {
  bitrixId: integer("bitrix_id").primaryKey(),
  title: text("title"),
  name: text("name"),
  phone: text("phone"),
  email: text("email"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }),
  sourceId: text("source_id"),
  // meta | linkedin | ai_call | dm | web | other
  channel: text("channel").notNull().default("other"),
  team: text("team"),
  language: text("language"),
  assignedTo: integer("assigned_to"),
  statusId: text("status_id"),
  // new | contacted | qualified | viewing | converted | junk
  stage: text("stage").notNull().default("new"),
  qualified: boolean("qualified").notNull().default(false),
  utmSource: text("utm_source"),
  utmMedium: text("utm_medium"),
  utmCampaign: text("utm_campaign"),
  campaignId: text("campaign_id"),
  firstCallAt: timestamp("first_call_at", { withTimezone: true }),
}, (t) => [
  index("leads_created_idx").on(t.createdAt),
  index("leads_assigned_idx").on(t.assignedTo),
  index("leads_phone_idx").on(t.phone),
]);

/** Deals, mirrored from Bitrix24. */
export const deals = pgTable("deals", {
  bitrixId: integer("bitrix_id").primaryKey(),
  leadId: integer("lead_id"),
  title: text("title"),
  team: text("team"),
  categoryId: integer("category_id"),
  stageId: text("stage_id"),
  // P = in progress, S = won, F = lost
  stageSemantic: text("stage_semantic"),
  amountAed: numeric("amount_aed").notNull().default("0"),
  commissionAed: numeric("commission_aed").notNull().default("0"),
  assignedTo: integer("assigned_to"),
  createdAt: timestamp("created_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
}, (t) => [index("deals_closed_idx").on(t.closedAt)]);

/** Calls answered by the AI receptionist. */
export const calls = pgTable("calls", {
  id: text("id").primaryKey(), // provider call id
  provider: text("provider").notNull().default("retell"),
  line: text("line"), // the number that was called
  fromNumber: text("from_number"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  durationSec: integer("duration_sec").notNull().default(0),
  language: text("language"),
  topic: text("topic"),
  // transferred | answered | voicemail | missed
  outcome: text("outcome").notNull().default("answered"),
  transferredTo: text("transferred_to"), // properties | spain
  summary: text("summary"),
  transcript: text("transcript"),
  recordingUrl: text("recording_url"),
  leadBitrixId: integer("lead_bitrix_id"),
}, (t) => [index("calls_started_idx").on(t.startedAt)]);

/** Ad spend per campaign per day (Meta, LinkedIn). */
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

/** Social accounts per day. */
export const socialDaily = pgTable("social_daily", {
  day: date("day").notNull(),
  platform: text("platform").notNull(), // instagram | facebook | linkedin | whatsapp
  followers: integer("followers"),
  reach: integer("reach"),
  dmsIn: integer("dms_in").notNull().default(0),
  dmsAiAnswered: integer("dms_ai_answered").notNull().default(0),
  dmsHumanAnswered: integer("dms_human_answered").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.day, t.platform] })]);

/** WhatsApp / DM messages (keeps context for AI replies). */
export const dmMessages = pgTable("dm_messages", {
  id: serial("id").primaryKey(),
  platform: text("platform").notNull().default("whatsapp"),
  contact: text("contact").notNull(),
  contactName: text("contact_name"),
  direction: text("direction").notNull(), // in | out
  by: text("by").notNull(), // contact | ai | human
  body: text("body").notNull(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  leadBitrixId: integer("lead_bitrix_id"),
}, (t) => [index("dm_contact_idx").on(t.contact, t.at)]);

/** Alerts raised by the alerts job. */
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
  captions: jsonb("captions").$type<Record<string, string>>().notNull().default({}), // per platform
  // Text and template for the image. Facts here come only from listing data or content/knowledge (rule 2).
  onImage: jsonb("on_image").$type<{
    template?: string; size?: string; headline?: string; subline?: string; facts?: string[];
    bigNumber?: string; source?: string; kind?: string;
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
