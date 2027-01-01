import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

config({ path: [".env.local", ".env"], quiet: true });

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set in environment variables");
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10, // maximum number of connections in the pool
  idleTimeoutMillis: 30_000, // neon close idle connections after 30 seconds
  connectionTimeoutMillis: 10_000, // db server connection timeout in miliseconds
});

// Neon suspends idle computes (scale-to-zero), which closes idle connections.
pool.on("error", (error) => {
  console.error("Postgres pool error:", error.message);
});

export const db = drizzle({ client: pool });
