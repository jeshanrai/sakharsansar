import { Prisma, PrismaClient } from "@prisma/client";

/**
 * Tries a database URL before it is saved.
 *
 * Three things are checked: that the URL connects at all, that the database
 * has every table and column this build of the dashboard reads (the Render
 * log of 12 Dec was exactly this: Order.email missing because a migration
 * had never been applied), and that it has team accounts to sign in with.
 * Nothing is written.
 */

export type CheckResult =
  | { ok: true; admins: number; missing: string[]; fixes: string[] }
  | { ok: false; error: string };

/**
 * The SQL in backend/prisma/fixes/ that adds each table or column, for the
 * production database, whose deploys do not apply migrations. Each file is
 * pasted whole into the Neon SQL editor and is safe to run twice. When a
 * migration adds tables or columns and gets a fix file, list them here.
 */
const FIXES: { file: string; adds: string[] }[] = [
  {
    file: "backend/prisma/fixes/2026-12-12-catch-up-order-columns.sql",
    adds: [
      "Setting",
      "Order.saleId",
      "Order.email",
      "Order.paymentMethod",
      "Order.paymentStatus",
      "Order.paymentRef",
      "Order.paymentProof",
      "Order.paymentVerifiedAt",
      "Order.paymentVerifiedBy",
    ],
  },
  {
    file: "backend/prisma/fixes/2026-12-13-portal-ledger-stock-audit.sql",
    adds: [
      "CreditCollection",
      "StockEntry",
      "AuditLog",
      "Order.channel",
      "Order.deliveryFee",
      "Order.discount",
      "Order.discountCode",
      "Order.freeDelivery",
      "Order.subtotal",
      "Order.unitPrice",
      "Sale.b2bClientId",
      "Sale.channel",
    ],
  },
];

/** The fix files that add what is missing, oldest first. */
export function fixesFor(missing: string[]): string[] {
  const names = new Set(missing.map((m) => m.replace(/ \(whole table\)$/, "")));
  return FIXES.filter((f) => f.adds.some((a) => names.has(a))).map((f) => f.file);
}

const TIMEOUT_MS = 25_000;

export function validUrl(url: string): string | null {
  if (!/^postgres(ql)?:\/\//.test(url)) {
    return "That doesn't look like a database URL. It should start with postgresql://";
  }
  try {
    new URL(url);
  } catch {
    return "That URL can't be read. Copy it again, all on one line.";
  }
  return null;
}

/** Tables and columns the generated client expects, as "Table.column". */
function expectedColumns(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const model of Prisma.dmmf.datamodel.models) {
    const table = model.dbName ?? model.name;
    out.set(
      table,
      model.fields
        .filter((f) => f.kind === "scalar" || f.kind === "enum")
        .map((f) => f.dbName ?? f.name),
    );
  }
  return out;
}

function friendly(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/password authentication failed|authentication failed/i.test(message)) {
    return "The database refused the password in that URL. Copy the URL again from Render or Neon.";
  }
  if (/ENOTFOUND|getaddrinfo|Can't reach database server|P1001/i.test(message)) {
    return "Couldn't reach the database. Check the internet connection and that the host in the URL is right.";
  }
  if (/does not exist|P1003/i.test(message)) {
    return "The server answered but that database name doesn't exist on it.";
  }
  if (/timed out|timeout/i.test(message)) {
    return "The database took too long to answer. Try again; a sleeping Neon database can take a few seconds to wake.";
  }
  return message.split("\n").filter(Boolean).slice(-1)[0] ?? message;
}

export async function checkDatabase(url: string): Promise<CheckResult> {
  const invalid = validUrl(url);
  if (invalid) return { ok: false, error: invalid };

  const client = new PrismaClient({ datasourceUrl: url });
  const work = (async (): Promise<CheckResult> => {
    await client.$queryRaw`SELECT 1`;
    const rows = await client.$queryRaw<{ table_name: string; column_name: string }[]>`
      SELECT table_name, column_name
      FROM information_schema.columns
      WHERE table_schema = current_schema()`;
    const have = new Map<string, Set<string>>();
    for (const r of rows) {
      if (!have.has(r.table_name)) have.set(r.table_name, new Set());
      have.get(r.table_name)!.add(r.column_name);
    }
    const missing: string[] = [];
    for (const [table, columns] of expectedColumns()) {
      const present = have.get(table);
      if (!present) {
        missing.push(`${table} (whole table)`);
        continue;
      }
      for (const c of columns) if (!present.has(c)) missing.push(`${table}.${c}`);
    }
    if (missing.some((m) => m.startsWith("Admin"))) {
      return { ok: false, error: "This database has no team accounts table. Is it the SakharSansar database?" };
    }
    const admins = await client.admin.count();
    return { ok: true, admins, missing, fixes: fixesFor(missing) };
  })();

  const timeout = new Promise<CheckResult>((resolve) =>
    setTimeout(() => resolve({ ok: false, error: friendly(new Error("timed out")) }), TIMEOUT_MS),
  );

  try {
    return await Promise.race([work, timeout]);
  } catch (err) {
    return { ok: false, error: friendly(err) };
  } finally {
    client.$disconnect().catch(() => {});
  }
}
