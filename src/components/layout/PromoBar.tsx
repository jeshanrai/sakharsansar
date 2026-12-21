"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Tag, Truck, Sparkles, Flame, CalendarDays, X } from "lucide-react";
import { COMMERCE } from "@/lib/site";
import { localeFromPath, t } from "@/lib/i18n";
import type { Locale } from "@/lib/hreflang";
import {
  MAGHE_DISMISS_KEY,
  MAGHE_DISMISS_LABEL,
  MAGHE_PHASES,
  magheBlockPath,
  magheCopy,
} from "@/lib/seasonal";

type Msg = {
  icon: typeof Tag;
  text: string;
  highlight?: string;
};

/**
 * The four promo lines, in the language of the page they sit above.
 *
 * The discount code itself is not translated — "SAKHAR10" is what the customer
 * types at checkout, and a translated coupon code is a coupon code that does
 * not work. Same reasoning as leaving "WhatsApp" alone.
 */
function messages(locale: Locale): Msg[] {
  const m = t(locale);
  return [
    { icon: Tag, text: m.promoDiscount, highlight: COMMERCE.discountCode },
    { icon: Sparkles, text: m.promoOrganic },
    { icon: Truck, text: m.promoShipping },
    { icon: Flame, text: m.promoWoodFired },
  ];
}

/**
 * The Maghe Sankranti order-by notice, in the promo bar's own 36px slot.
 *
 * It takes the slot rather than adding a bar: the nav and every page's hero
 * are offset for exactly one 36px bar, and a second would mean changing them
 * all for four weeks. While it shows, the promo marquee is hidden; close it
 * and the marquee comes back. All three phases are rendered and CSS shows the
 * one the head script picked (src/lib/seasonal.ts), so this needs no state.
 *
 * Closing is remembered per phase, so a closed notice comes back only when
 * its words change, on 12 and 14 January. Wide screens get the line standing still; below
 * 1280px it does not fit in one line, so it moves like the promo it replaces.
 */
function MagheBar({ locale }: { locale: Locale }) {
  const href = magheBlockPath(locale);

  const close = () => {
    const root = document.documentElement;
    const phase = root.getAttribute("data-maghe");
    if (!phase) return;
    try {
      localStorage.setItem(MAGHE_DISMISS_KEY, phase);
    } catch {
      // Private mode: closed for this page view only.
    }
    root.setAttribute("data-maghe-bar", "off");
  };

  return (
    <div data-season="maghe-bar" data-nosnippet lang={locale} className="absolute inset-0 flex items-center">
      <div className="relative flex-1 min-w-0 h-full overflow-hidden motion-reduce:overflow-x-auto motion-reduce:[scrollbar-width:none]">
        {MAGHE_PHASES.map((phase) => {
          const { line, cta } = magheCopy(locale, phase);
          const item = (copy: number) => (
            <p
              key={copy}
              aria-hidden={copy > 0 || undefined}
              className={`flex shrink-0 items-center gap-2.5 px-7 text-[12px] font-medium tracking-wide ${copy > 0 ? "motion-reduce:hidden" : ""}`}
            >
              <CalendarDays className="w-3.5 h-3.5 text-honey shrink-0" strokeWidth={1.75} aria-hidden />
              <span>{line}</span>
              {cta && (
                <Link
                  href={href}
                  tabIndex={copy > 0 ? -1 : undefined}
                  className="text-honey underline decoration-honey/40 underline-offset-[3px] hover:decoration-honey"
                >
                  {cta}
                </Link>
              )}
              <span className="text-honey/45 select-none" aria-hidden>✦</span>
            </p>
          );
          return (
            <div key={phase} data-season={`maghe-${phase}`} className="h-full">
              <p className="hidden xl:flex h-full items-center justify-center gap-2.5 px-6 text-[12px] font-medium tracking-wide whitespace-nowrap">
                <CalendarDays className="w-3.5 h-3.5 text-honey shrink-0" strokeWidth={1.75} aria-hidden />
                <span>{line}</span>
                {cta && (
                  <Link
                    href={href}
                    className="text-honey underline decoration-honey/40 underline-offset-[3px] hover:decoration-honey"
                  >
                    {cta}
                  </Link>
                )}
              </p>
              {/* Four copies sliding by half, so the loop has no gap even when
                  the line is short and the screen nearly 1280px wide. Paced by
                  length, about the promo marquee's reading speed. */}
              <div className="xl:hidden h-full flex items-center">
                <div
                  className="flex animate-marquee whitespace-nowrap will-change-transform focus-within:[animation-play-state:paused]"
                  style={{ animationDuration: `${Math.round((line.length + (cta?.length ?? 0)) * 0.42)}s` }}
                >
                  {[0, 1, 2, 3].map(item)}
                </div>
              </div>
            </div>
          );
        })}
        <div
          aria-hidden
          className="xl:hidden pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-jaggery to-transparent motion-reduce:hidden"
        />
      </div>
      <button
        type="button"
        onClick={close}
        aria-label={MAGHE_DISMISS_LABEL[locale]}
        className="h-9 w-9 shrink-0 grid place-items-center text-cream/70 hover:text-cream border-l border-honey/15 transition-colors"
      >
        <X className="w-4 h-4" strokeWidth={1.75} aria-hidden />
      </button>
    </div>
  );
}

/**
 * `maghe` comes from the root layout, which asks magheLive() on the server.
 * It is not worked out here: this component also renders in the browser, and
 * a clock read in both places can disagree, which is a hydration error.
 */
export default function PromoBar({ maghe = false }: { maghe?: boolean }) {
  const pathname = usePathname();
  // Don't show on admin/portfolio internal pages
  if (pathname?.startsWith("/portfolio")) return null;

  // The bar is rendered by the root layout, which has no locale of its own —
  // but this is a client component, and the path is enough. It resolves during
  // the static prerender too, so the Nepali copy is in the served HTML rather
  // than swapped in after hydration.
  const locale = localeFromPath(pathname);
  const MESSAGES = messages(locale);

  // Rendered twice so the -50% marquee slide loops seamlessly. Only the first
  // copy is content: the second is the same four strings again, and without
  // `aria-hidden` a screen reader read the whole promo bar twice before
  // reaching the page, while crawlers saw ~60 words of duplicated boilerplate
  // ahead of the real content on every URL.
  const renderSet = (key: string | number, duplicate = false) => (
    <div key={key} className="flex items-center shrink-0" aria-hidden={duplicate || undefined}>
      {MESSAGES.map((msg, i) => (
        <div key={i} className="flex items-center gap-2.5 px-7">
          <msg.icon className="w-3.5 h-3.5 text-honey shrink-0" strokeWidth={1.75} />
          <span className="text-[12px] font-medium tracking-wide">
            {msg.text}
            {msg.highlight && (
              <>
                {" "}
                <span className="inline-flex items-baseline gap-0.5">
                  <span className="text-cream/40">&ldquo;</span>
                  <span className="font-display font-bold text-honey tracking-tight">
                    {msg.highlight}
                  </span>
                  <span className="text-cream/40">&rdquo;</span>
                </span>
              </>
            )}
          </span>
          <span className="text-honey/45 select-none" aria-hidden>✦</span>
        </div>
      ))}
    </div>
  );

  return (
    <div
      role="region"
      aria-label="Promotional offers"
      // Absolute, not fixed: it shows on arrival and scrolls away with the
      // page. On a phone the fixed bar plus the nav took 108px — 15% of the
      // screen — on every scroll position. The nav slides up to meet the top
      // as this leaves (see Navbar).
      className="absolute top-0 inset-x-0 z-[60] h-9 bg-jaggery text-cream overflow-hidden border-b border-honey/15"
    >
      {maghe && <MagheBar locale={locale} />}
      {/* Hidden by CSS while the Maghe notice is showing. */}
      <div data-season="promo" className="h-full">
        <div className="relative h-full flex items-center overflow-hidden">
          <div className="flex animate-marquee whitespace-nowrap will-change-transform">
            {renderSet("a")}
            {renderSet("b", true)}
          </div>
        </div>
        {/* Edge fades for soft entry/exit */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-jaggery to-transparent"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-12 bg-gradient-to-l from-jaggery to-transparent"
        />
      </div>
    </div>
  );
}
