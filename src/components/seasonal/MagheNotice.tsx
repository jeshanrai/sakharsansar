import Link from "next/link";
import { CalendarDays, Truck } from "lucide-react";
import type { Locale } from "@/lib/hreflang";
import { MAGHE_DELIVERY, MAGHE_PHASES, magheBlockPath, magheCopy } from "@/lib/seasonal";

/**
 * The Maghe Sankranti order-by notices. See src/lib/seasonal.ts for the
 * schedule and for how the right variant is chosen.
 *
 * Both render all three phases. CSS in globals.css hides every one but the
 * phase the head script wrote on <html>, and hides the lot when there is none.
 * There is no state and no hook here, so the same markup comes out of a server
 * page and out of the client-only order drawer.
 *
 * `data-nosnippet` keeps the hidden variants, and the live one, out of Google's
 * result snippets: a search result quoting "delivery has closed" in March is
 * worse than no notice at all.
 */

/**
 * One line, set near an order button: product pages, /shop, the order drawer.
 * `delivery` adds the delivery-time line under it. That line belongs to no
 * phase: it shows whenever the date line does, and goes with it.
 */
export function MagheLine({
  locale = "en",
  className = "",
  delivery = false,
}: {
  locale?: Locale;
  className?: string;
  delivery?: boolean;
}) {
  return (
    <div data-season="maghe" data-nosnippet className={className}>
      {MAGHE_PHASES.map((phase) => (
        <p
          key={phase}
          data-season={`maghe-${phase}`}
          className="flex items-start gap-2 text-[14px] leading-relaxed text-jaggery/80"
        >
          <CalendarDays aria-hidden className="w-4 h-4 mt-[3px] shrink-0 text-caramel-deep" strokeWidth={1.75} />
          <span>{magheCopy(locale, phase).line}</span>
        </p>
      ))}
      {delivery && (
        <p className="flex items-start gap-2 mt-1 text-[14px] leading-relaxed text-jaggery/80">
          <Truck aria-hidden className="w-4 h-4 mt-[3px] shrink-0 text-caramel-deep" strokeWidth={1.75} />
          <span>{MAGHE_DELIVERY[locale]}</span>
        </p>
      )}
    </div>
  );
}

/**
 * The sentence in a post, from a `:::seasonal maghe` line in its body. Set as
 * a body paragraph so it reads as part of the article, with the article's own
 * link style.
 */
export function MaghePostSentence({ locale = "en" }: { locale?: Locale }) {
  const href = magheBlockPath(locale);
  return (
    <div data-season="maghe" data-nosnippet>
      {MAGHE_PHASES.map((phase) => {
        const [before, label, after] = magheCopy(locale, phase).post;
        return (
          <p key={phase} data-season={`maghe-${phase}`} className="text-jaggery/85 text-lede leading-[1.72] mb-7">
            {before}
            <Link
              href={href}
              className="py-1 text-grove underline decoration-grove/30 underline-offset-[3px] hover:decoration-grove transition-colors"
            >
              {label}
            </Link>
            {after}
          </p>
        );
      })}
    </div>
  );
}
