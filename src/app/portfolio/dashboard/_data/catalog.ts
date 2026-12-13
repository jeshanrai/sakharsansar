import data from "@/data/content.json";

/**
 * The products the dashboard offers in its pickers: the same records the
 * storefront sells from (src/data/content.json), so a name picked here is
 * the exact name a website order writes, and stock and reports match them up.
 */
export type CatalogProduct = { name: string; price: number; weight: string | null; image: string | null };

type Raw = { name: string; price?: string; weight?: string; image?: string };

/** "Rs. 450" → 450 */
const parsePrice = (s?: string) => (s ? parseInt(s.replace(/[^0-9]/g, ""), 10) || 0 : 0);

export const CATALOG: CatalogProduct[] = (data.products as Raw[]).map((p) => ({
  name: p.name,
  price: parsePrice(p.price),
  weight: p.weight ?? null,
  image: p.image ?? null,
}));

export function catalogProduct(name: string): CatalogProduct | undefined {
  return CATALOG.find((p) => p.name === name);
}
