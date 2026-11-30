import "./_env";
import bcrypt from "bcryptjs";
import { db, schema, sqlClient } from "../src/db";
import { runJob } from "../src/jobs/run";
import { runAlerts } from "../src/jobs/alerts";

/**
 * Fills TICK with 60 days of made-up demo data so every screen has something to show.
 * Run: pnpm db:seed      Remove later: pnpm db:clear  (then connect the real Bitrix24)
 */
let s = 20261127;
const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(items: [T, number][]) => { let r = rnd() * items.reduce((a, [, w]) => a + w, 0); for (const [v, w] of items) { if ((r -= w) <= 0) return v; } return items[0][0]; };
const between = (a: number, b: number) => a + rnd() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const DAY = 864e5, NOW = Date.now();

const FIRST = ["Ahmed", "Sara", "Omar", "Elena", "Raj", "Fatima", "James", "Olga", "Carlos", "Aisha", "Priya", "Mikhail", "Laura", "Hassan", "Sophie", "Yusuf", "Natalia", "David", "Mariam", "Javier"];
const LAST = ["Al Mansoori", "Khan", "Petrova", "Smith", "Garcia", "Haddad", "Sharma", "Ivanov", "Rossi", "Fernandez", "Nasser", "Brown", "Kumar", "Lopez", "Volkova"];
const name = () => `${FIRST[int(0, FIRST.length - 1)]} ${LAST[int(0, LAST.length - 1)]}`;
const phone = () => `+9715${int(0, 8)}${String(int(1000000, 9999999))}`;

async function main() {
  console.log("Seeding demo data…");
  await sqlClient`truncate leads, deals, calls, ad_spend_daily, social_daily, dm_messages, alerts, sync_runs, agents`;

  // Admin login
  const email = (process.env.SEED_ADMIN_EMAIL || "admin@rinoinvest.com").toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD || "ChangeMe123!";
  await db.insert(schema.users).values({ email, name: "Head", role: "head", passwordHash: await bcrypt.hash(password, 10) })
    .onConflictDoNothing({ target: schema.users.email });

  // Agents: 4 per team, first is the team head
  const agentDefs: [string, "properties" | "spain", number][] = [
    ["Karim Haddad", "properties", 9], ["Anna Petrova", "properties", 14], ["Rahul Menon", "properties", 22], ["Lina Saeed", "properties", 35],
    ["Javier Ortega", "spain", 11], ["Claudia Romero", "spain", 18], ["Tom Becker", "spain", 26], ["Noura Al Ali", "spain", 48],
  ];
  const agents = agentDefs.map(([n, team, speed], i) => ({ bitrixUserId: 101 + i, name: n, team, isHead: i % 4 === 0, speed }));
  await db.insert(schema.agents).values(agents.map(({ bitrixUserId, name, team, isHead }) => ({ bitrixUserId, name, team, isHead, email: `${name.split(" ")[0].toLowerCase()}@rinoinvest.com` })));

  // Campaigns
  const camps = [
    { platform: "meta", id: "120210001", name: "Dubai Off-plan · Lead form", base: 520 },
    { platform: "meta", id: "120210002", name: "Palm Jumeirah Villas · Lead form", base: 380 },
    { platform: "meta", id: "120210003", name: "Spain Golden Visa · Lead form", base: 300 },
    { platform: "meta", id: "120210004", name: "Marbella Investment · Retargeting", base: 190 },
    { platform: "linkedin", id: "6510001", name: "Spain Business Setup · LinkedIn", base: 330 },
    { platform: "linkedin", id: "6510002", name: "Dubai Investors · LinkedIn", base: 240 },
  ];

  const leads: (typeof schema.leads.$inferInsert)[] = [];
  const deals: (typeof schema.deals.$inferInsert)[] = [];
  const calls: (typeof schema.calls.$inferInsert)[] = [];
  const spend: (typeof schema.adSpendDaily.$inferInsert)[] = [];
  const social: (typeof schema.socialDaily.$inferInsert)[] = [];
  const LINES = Array.from({ length: 10 }, (_, i) => `+9714${4500100 + i}`);
  const LANGS: [string, number][] = [["English", 45], ["Arabic", 22], ["Russian", 10], ["Hindi", 8], ["Spanish", 6], ["Urdu", 4], ["French", 3], ["German", 2]];
  const TOPICS_P = ["Off-plan apartment enquiry", "Villa viewing request", "Rental yield question", "Mortgage and payment plan", "Selling a property", "Palm Jumeirah listing"];
  const TOPICS_S = ["Spain Golden Visa", "Marbella villa enquiry", "Company setup in Spain", "Málaga apartment investment", "Spanish residency"];
  const TOPICS_O = ["Office hours and location", "Supplier enquiry", "Job application", "Existing client follow-up"];
  let leadId = 50000, dealId = 9000, callNo = 0;
  let followers = { instagram: 18400, facebook: 9200, linkedin: 6100 };

  for (let d = 59; d >= 0; d--) {
    const dayStart = new Date(NOW - d * DAY); dayStart.setUTCHours(0, 0, 0, 0);
    const iso = dayStart.toISOString().slice(0, 10);
    const dow = dayStart.getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const trend = 1 + (59 - d) * 0.004; // slowly growing

    // Ad spend
    for (const c of camps) {
      const sp = c.base * between(0.8, 1.2) * (weekend ? 0.85 : 1) * trend;
      const imp = Math.round(sp * between(28, 40));
      spend.push({ day: iso, platform: c.platform, campaignId: c.id, campaignName: c.name, team: /spain|marbella/i.test(c.name) ? "spain" : "properties",
        spendAed: sp.toFixed(2), impressions: imp, clicks: Math.round(imp * between(0.009, 0.018)), platformLeads: Math.round(sp / between(85, 140)) });
    }

    // Leads
    const n = Math.round(between(20, 30) * (weekend ? 0.75 : 1) * trend);
    for (let i = 0; i < n; i++) {
      const created = new Date(dayStart.getTime() + (pick([[8, 1], [10, 3], [12, 3], [15, 3], [18, 4], [20, 3], [22, 1]]) + rnd() * 2) * 3600e3 - 4 * 3600e3);
      if (created.getTime() > NOW) continue;
      const channel = pick<string>([["meta", 38], ["linkedin", 9], ["ai_call", 20], ["dm", 17], ["web", 14], ["other", 2]]);
      const team = channel === "linkedin" ? pick<"properties" | "spain">([["spain", 70], ["properties", 30]]) : pick<"properties" | "spain">([["properties", 70], ["spain", 30]]);
      const teamAgents = agents.filter((a) => a.team === team);
      const agent = teamAgents[int(0, teamAgents.length - 1)];
      const junk = rnd() < 0.05;
      const ageMin = (NOW - created.getTime()) / 60000;
      const delay = Math.exp(Math.log(agent.speed) + (rnd() - 0.5) * 1.6);
      const called = !junk && rnd() < 0.9 && delay < ageMin;
      const r = rnd();
      const stage = junk ? "junk" : !called ? "new" : r < 0.05 && d > 4 ? "converted" : r < 0.14 && d > 2 ? "viewing" : r < 0.34 ? "qualified" : "contacted";
      const camp = channel === "meta" || channel === "linkedin" ? camps.filter((c) => c.platform === channel && (team === "spain") === /spain|marbella/i.test(c.name))[0] ?? camps.find((c) => c.platform === channel) : null;
      const id = ++leadId;
      leads.push({
        bitrixId: id, title: `${channel === "ai_call" ? "AI call" : channel === "dm" ? "WhatsApp" : channel === "web" ? "Website" : camp?.name ?? "Lead"} · ${name()}`,
        name: name(), phone: phone(), createdAt: created, updatedAt: created, sourceId: channel.toUpperCase(), channel, team,
        language: channel === "ai_call" || channel === "dm" ? pick(LANGS) : null, assignedTo: agent.bitrixUserId,
        statusId: stage.toUpperCase(), stage, qualified: ["qualified", "viewing", "converted"].includes(stage),
        utmSource: channel === "meta" ? "facebook" : channel === "linkedin" ? "linkedin" : null, utmCampaign: camp?.name ?? null, campaignId: camp?.id ?? null,
        firstCallAt: called ? new Date(created.getTime() + delay * 60000) : null,
      });
      if (stage === "converted" || (stage === "viewing" && rnd() < 0.35)) {
        const closed = new Date(created.getTime() + between(4, 20) * DAY);
        const won = stage === "converted" && closed.getTime() < NOW;
        const amount = team === "spain" ? between(180e3, 950e3) : between(1.1e6, 6.5e6);
        deals.push({ bitrixId: ++dealId, leadId: id, title: `${team === "spain" ? "Spain" : "Dubai"} · ${name()}`, team, categoryId: team === "spain" ? 1 : 0,
          stageId: won ? "WON" : "PREPARATION", stageSemantic: won ? "S" : "P", amountAed: amount.toFixed(0),
          commissionAed: (amount * (team === "spain" ? 0.05 : 0.02)).toFixed(0), assignedTo: agent.bitrixUserId, createdAt: created, closedAt: won ? closed : null });
      }
    }

    // AI receptionist calls
    const nc = Math.round(between(40, 62) * (weekend ? 0.7 : 1) * trend);
    for (let i = 0; i < nc; i++) {
      const hour = pick([[8, 2], [9, 4], [10, 7], [11, 8], [12, 7], [13, 5], [14, 4], [15, 5], [16, 6], [17, 7], [18, 7], [19, 6], [20, 4], [21, 3], [22, 2], [23, 1], [2, 1]]);
      const started = new Date(dayStart.getTime() + (hour + rnd()) * 3600e3 - 4 * 3600e3);
      if (started.getTime() > NOW) continue;
      const outcome = pick<string>([["transferred", 45], ["answered", 40], ["voicemail", 8], ["missed", 7]]);
      const team = outcome === "transferred" ? pick<"properties" | "spain">([["properties", 70], ["spain", 30]]) : null;
      const topic = team === "spain" ? TOPICS_S[int(0, TOPICS_S.length - 1)] : team ? TOPICS_P[int(0, TOPICS_P.length - 1)] : TOPICS_O[int(0, TOPICS_O.length - 1)];
      const lang = pick(LANGS);
      const dur = outcome === "missed" ? int(0, 4) : outcome === "voicemail" ? int(20, 50) : int(60, 420);
      calls.push({
        id: `demo_${++callNo}`, provider: "demo", line: LINES[int(0, 9)], fromNumber: phone(), startedAt: started, durationSec: dur, language: lang, topic, outcome,
        transferredTo: team,
        summary: outcome === "missed" ? "Caller hung up before speaking." : outcome === "voicemail" ? "Left a voicemail asking for a call back."
          : team ? `${topic}. Caller spoke ${lang}, shared budget and timeline, and was transferred to the ${team === "spain" ? "Spain Business" : "Properties"} team.`
          : `${topic}. The AI answered the question; no transfer needed.`,
        leadBitrixId: team ? leadId - int(0, 20) : null,
      });
    }

    // Social
    followers = { instagram: followers.instagram + int(5, 40), facebook: followers.facebook + int(-2, 12), linkedin: followers.linkedin + int(2, 15) };
    const wa = int(25, 55), ig = int(10, 25);
    social.push(
      { day: iso, platform: "instagram", followers: followers.instagram, reach: int(9000, 22000), dmsIn: ig, dmsAiAnswered: Math.round(ig * 0.6), dmsHumanAnswered: Math.round(ig * 0.35) },
      { day: iso, platform: "facebook", followers: followers.facebook, reach: int(4000, 11000), dmsIn: int(3, 10), dmsAiAnswered: 2, dmsHumanAnswered: 4 },
      { day: iso, platform: "linkedin", followers: followers.linkedin, reach: int(1500, 5000) },
      { day: iso, platform: "whatsapp", dmsIn: wa, dmsAiAnswered: Math.round(wa * 0.7), dmsHumanAnswered: Math.round(wa * 0.28) },
    );
  }

  const chunks = async <T,>(rows: T[], fn: (c: T[]) => Promise<unknown>) => { for (let i = 0; i < rows.length; i += 500) await fn(rows.slice(i, i + 500)); };
  await chunks(leads, (c) => db.insert(schema.leads).values(c));
  await chunks(deals, (c) => db.insert(schema.deals).values(c));
  await chunks(calls, (c) => db.insert(schema.calls).values(c));
  await chunks(spend, (c) => db.insert(schema.adSpendDaily).values(c));
  await chunks(social, (c) => db.insert(schema.socialDaily).values(c));
  await runJob("alerts", runAlerts);

  console.log(`✔ ${leads.length} leads, ${deals.length} deals, ${calls.length} calls, ${spend.length} spend rows, ${agents.length} agents`);
  console.log(`✔ Sign in at http://localhost:3000 with ${email} / ${password}`);
}

main().then(() => sqlClient.end()).catch((e) => { console.error(e); process.exit(1); });
