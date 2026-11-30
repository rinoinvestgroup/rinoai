import "./_env";
import bcrypt from "bcryptjs";
import { db, schema, sqlClient } from "../src/db";
import { ROLES, type Role } from "../src/lib/roles";

async function run() {
// Usage: pnpm user:create <email> <password> <role> "<Name>"   (role: head | marketing | accountant | sales_head | team_head)
const [email, password, role = "head", ...nameParts] = process.argv.slice(2);
if (!email || !password || !ROLES.includes(role as Role)) {
  console.log(`Usage: pnpm user:create <email> <password> <${ROLES.join("|")}> "<Name>"`);
  process.exit(1);
}
const name = nameParts.join(" ") || email.split("@")[0];
await db.insert(schema.users).values({ email: email.toLowerCase(), name, role, passwordHash: await bcrypt.hash(password, 10) })
  .onConflictDoUpdate({ target: schema.users.email, set: { role, name, passwordHash: await bcrypt.hash(password, 10), active: true } });
console.log(`✔ ${email} can now sign in as ${role}`);
await sqlClient.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
