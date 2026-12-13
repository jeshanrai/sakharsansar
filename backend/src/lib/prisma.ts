import { PrismaClient } from "@prisma/client";

/**
 * Prisma's pool defaults to (physical CPUs × 2 + 1) connections, which on a
 * small host can be 3. The dashboard's busier screens ask the database for
 * several things at once (Overview: six), and past the pool size they queue
 * and each wave costs another round trip. Neon's pooler takes far more
 * connections than this, so ask for 10 unless the URL already says.
 */
const POOL_SIZE = 10;

function withPoolSize(url: string): string {
  if (/[?&]connection_limit=/.test(url)) return url;
  return `${url}${url.includes("?") ? "&" : "?"}connection_limit=${POOL_SIZE}`;
}

const url = process.env.DATABASE_URL;
const prisma = new PrismaClient(url ? { datasourceUrl: withPoolSize(url) } : undefined);

export default prisma;
