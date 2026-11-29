import { COMMERCE } from "@/lib/site";

/**
 * What an order costs, worked out once.
 *
 * The promo bar promises a discount code "at checkout" and free delivery inside
 * Kathmandu Valley over the threshold, so the drawer has to honour both with
 * the same figures from COMMERCE that the promises were written from.
 *
 * Thresholds are inclusive: an order of exactly Rs. 2,000 qualifies. The rule
 * reads "Rs. 2,000 or more", and the customer who did the sum to land on it
 * should get what the sum promised.
 *
 * Free delivery needs both: the subtotal at or over the threshold AND an
 * address inside Kathmandu Valley (Kathmandu, Lalitpur, Bhaktapur). Outside
 * the valley delivery is always charged. Until the customer has said which
 * side of the valley line they are on, `freeDelivery` is false and
 * `freeIfValley` says whether choosing the valley would make it free.
 *
 * Charged delivery is not priced here: no rate is set, and it is confirmed on
 * the call, as the shipping policy says.
 */
export type DeliveryArea = "valley" | "outside";

export type OrderPricing = {
  subtotal: number;
  /** The code as applied, upper-cased, or null when none applies. */
  discountCode: string | null;
  discount: number;
  total: number;
  /** Free for this order, as placed: subtotal qualifies and area is the valley. */
  freeDelivery: boolean;
  /** The subtotal qualifies; delivery is free if the address is in the valley. */
  freeIfValley: boolean;
  /** How much more would unlock free delivery in the valley; 0 once it qualifies. */
  toFreeDelivery: number;
};

export type CodeStatus = "none" | "applied" | "invalid" | "below-minimum";

export function normaliseCode(code: string): string {
  return code.trim().toUpperCase();
}

export function codeStatus(code: string, subtotal: number): CodeStatus {
  const c = normaliseCode(code);
  if (!c) return "none";
  if (c !== COMMERCE.discountCode) return "invalid";
  if (subtotal < COMMERCE.discountMinimum) return "below-minimum";
  return "applied";
}

export function priceOrder(subtotal: number, code = "", area: DeliveryArea | null = null): OrderPricing {
  const applied = codeStatus(code, subtotal) === "applied";
  const discount = applied ? Math.round((subtotal * COMMERCE.discountPercent) / 100) : 0;
  const total = subtotal - discount;
  // Free delivery is judged on the subtotal, before the discount, so typing
  // the code never costs the customer their free delivery.
  const freeIfValley = subtotal >= COMMERCE.freeShippingThreshold;
  return {
    subtotal,
    discountCode: applied ? COMMERCE.discountCode : null,
    discount,
    total,
    freeDelivery: freeIfValley && area === "valley",
    freeIfValley,
    toFreeDelivery: freeIfValley ? 0 : COMMERCE.freeShippingThreshold - subtotal,
  };
}

/** The short reference a customer can read out on the phone: the tail of the
 *  order's id. The dashboard shows the same one, so both ends can find it. */
export function orderRef(id: string): string {
  return id.slice(-6).toUpperCase();
}
