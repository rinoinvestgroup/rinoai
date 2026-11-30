import {
  pgTable, text, integer, timestamp, boolean, numeric, serial, date, jsonb, primaryKey, uniqueIndex, index,
} from "drizzle-orm/pg-core";

/** People who can sign in to TICK. */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  // head | marketing | accountant | sales_head | team_head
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

/** Key/value settings editable in the Settings page. */
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});
