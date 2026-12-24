import { Pool } from "pg";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL não está configurada.");
}

declare global {
  // eslint-disable-next-line no-var
  var mister26Pool: Pool | undefined;
}

export const db =
  globalThis.mister26Pool ??
  new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });

if (process.env.NODE_ENV !== "production") {
  globalThis.mister26Pool = db;
}
