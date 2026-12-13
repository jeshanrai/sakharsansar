import prisma from "./prisma";

/**
 * Credit sales and the money collected against them.
 *
 * A CREDIT sale is owed in full until collections are recorded against it
 * (CreditCollection). What is still owed on a sale is its amount less what
 * has been collected; nothing is stored, so editing a collection can never
 * leave a stale balance behind.
 */

/** Total collected per sale, for the given sales. Deleted collections don't count. */
export async function collectedBySale(saleIds: string[]): Promise<Map<string, number>> {
  if (saleIds.length === 0) return new Map();
  const rows = await prisma.creditCollection.groupBy({
    by: ["saleId"],
    where: { saleId: { in: saleIds }, deletedAt: null },
    _sum: { amount: true },
  });
  return new Map(rows.map((r) => [r.saleId, r._sum.amount || 0]));
}

/** What is still owed on a sale, never below zero. Only CREDIT sales owe anything. */
export function owedOn(sale: { amount: number; paymentMethod: string }, collected: number): number {
  if (sale.paymentMethod !== "CREDIT") return 0;
  return Math.max(0, Math.round((sale.amount - collected) * 100) / 100);
}

/** Two amounts equal to the paisa. */
export function samePaisa(a: number, b: number): boolean {
  return Math.round(a * 100) === Math.round(b * 100);
}

/** An amount from a request body: a positive number of rupees, or null. */
export function amountFrom(v: unknown): number | null {
  const n = Math.round(Number(v) * 100) / 100;
  return Number.isFinite(n) && n > 0 ? n : null;
}
