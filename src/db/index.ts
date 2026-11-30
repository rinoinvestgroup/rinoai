import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

// One connection pool, reused across hot reloads in development.
// postgres.js connects lazily, so importing this file never opens a connection by itself.
const g = globalThis as unknown as { __tickSql?: ReturnType<typeof postgres> };

export const sqlClient =
  g.__tickSql ?? postgres(process.env.DATABASE_URL ?? "postgres://tick:tick@localhost:5432/tick", { max: 5, prepare: false });
if (process.env.NODE_ENV !== "production") g.__tickSql = sqlClient;

export const db = drizzle({ client: sqlClient, schema });
export { schema };
