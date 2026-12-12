import content from "@/data/content.json";
import { MARKET } from "./site";
import { parsePrice } from "./seo";

/**
 * The sums the copy does with our prices, worked out in one place.
 *
 * The block went Rs. 400 -> 450 -> 500 -> 450 between 29 Nov and 12 Dec 2026.
 * Each time, the shelf price in content.json moved and the figures written
 * around it did not: the cost per cup, the gap to Gulmi, "a sixth cheaper by
 * weight". Article copy reads these through tokens in article.ts, the shop
 * page imports them, and a price change is one edit to content.json again.
 */

function product(slug: string) {
  const p = content.products.find((x) => x.slug === slug);
  if (!p) throw new Error(`price-facts: no product "${slug}" in content.json`);
  const price = Number(parsePrice(p.price));
  const m = p.weight.match(/([\d.]+)\s*(kg|g)\b/i);
  if (!price || !m) throw new Error(`price-facts: cannot read "${p.price}" / "${p.weight}"`);
  const grams = Number(m[1]) * (m[2].toLowerCase() === "kg" ? 1000 : 1);
  return { price, perKg: Math.round((price * 1000) / grams) };
}

const block = product("organic-jaggery-block");
const powder = product("jaggery-powder");

/** The 1 kg block's shelf price, in NPR. */
export const BLOCK_PRICE = block.price;
export const BLOCK_PER_KG = block.perKg;
/** The 250 g powder pouch's shelf price, in NPR. */
export const POWDER_PRICE = powder.price;
/** The powder, worked out per kilo. */
export const POWDER_PER_KG = powder.perKg;

/** What a cup sweetened with `gramsPerCup` of our block costs: "Rs. 2.25".
 *  Two decimals, because every strength sits between one and four rupees. */
export function cupCost(gramsPerCup: number, perKg: number = BLOCK_PER_KG): string {
  return `Rs. ${((perKg * gramsPerCup) / 1000).toFixed(2)}`;
}

/** NPR a kilo between our block and Gulmi's Thorgeli (MARKET.gulmiPerKg). */
export const GULMI_GAP = BLOCK_PER_KG - MARKET.gulmiPerKg;

/** 0.245 -> "a quarter": the plain fraction a reader would say out loud. */
function roughly(x: number): string {
  const words: [number, string][] = [
    [1 / 2, "half"],
    [1 / 3, "a third"],
    [1 / 4, "a quarter"],
    [1 / 5, "a fifth"],
    [1 / 6, "a sixth"],
    [1 / 8, "an eighth"],
    [1 / 10, "a tenth"],
  ];
  return words.reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))[1];
}

/** How much cheaper the block is than the powder, by weight: "a quarter". */
export const BLOCK_SAVING = roughly(1 - BLOCK_PER_KG / POWDER_PER_KG);
/** How much more the powder costs than the block, by weight: "a third". */
export const POWDER_PREMIUM = roughly(POWDER_PER_KG / BLOCK_PER_KG - 1);
