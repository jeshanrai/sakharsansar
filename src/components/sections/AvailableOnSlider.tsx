import { ShoppingBag, Truck } from "lucide-react";
import type { Locale } from "@/lib/hreflang";
import { DELIVERY } from "@/lib/site";

/**
 * Where else the sakhar can be had: on Daraz, and delivered by Nepal Can
 * Move. Confirmed by the owner on 2 Dec 2026 as the only two names.
 *
 * Text badges, not logos, and no links: we hold no official logo files and no
 * Daraz store URL yet. When those arrive, add `href` here rather than guessing
 * a store address. (The older FindUsSection listed retailers nobody has
 * confirmed and is deliberately not rendered.)
 */
const COPY = {
  en: {
    region: "Where to find us",
    eyebrow: "Also available",
    items: [
      { name: "Daraz", label: "Shop on", icon: ShoppingBag },
      { name: DELIVERY.outsideValleyCarrier, label: "Delivered by", icon: Truck },
    ],
  },
  ne: {
    region: "हामीलाई कहाँ भेट्ने",
    eyebrow: "यहाँ पनि पाइन्छ",
    items: [
      { name: "Daraz", label: "किन्नुहोस्", icon: ShoppingBag },
      { name: DELIVERY.outsideValleyCarrier, label: "डेलिभरी साझेदार", icon: Truck },
    ],
  },
} as const;

/** Two names are too few to fill a wide screen, so each loop shows them
 *  three times. Only the very first pair is read by screen readers. */
const REPEAT = 3;

export default function AvailableOnSlider({ locale = "en" }: { locale?: Locale }) {
  const copy = locale === "ne" ? COPY.ne : COPY.en;

  const renderSet = (setKey: string, duplicate = false) => (
    <div className="flex items-center shrink-0" aria-hidden={duplicate || undefined}>
      {Array.from({ length: REPEAT }).flatMap((_, r) =>
        copy.items.map((item) => (
          <div
            key={`${setKey}-${r}-${item.name}`}
            aria-hidden={(!duplicate && r > 0) || undefined}
            className="flex items-center gap-4 mx-4 sm:mx-6 px-6 sm:px-8 py-4 sm:py-5 rounded-full border border-jaggery/15 bg-white/60"
          >
            <item.icon className="w-6 h-6 sm:w-7 sm:h-7 text-caramel-deep shrink-0" strokeWidth={1.5} aria-hidden />
            <span className="flex flex-col leading-tight">
              <span className="label-caps text-jaggery/60">{item.label}</span>
              <span className="font-serif text-xl sm:text-2xl text-jaggery whitespace-nowrap">{item.name}</span>
            </span>
          </div>
        )),
      )}
    </div>
  );

  return (
    <section
      aria-label={copy.region}
      className="relative py-14 sm:py-20 bg-cream border-t border-jaggery/10 overflow-hidden"
    >
      <div className="text-center mb-8 sm:mb-10 px-6">
        <div className="inline-flex items-center gap-3">
          <span className="w-8 h-px bg-caramel-deep/50" />
          <span className="label-caps text-caramel-deep">{copy.eyebrow}</span>
          <span className="w-8 h-px bg-caramel-deep/50" />
        </div>
      </div>

      <div className="relative overflow-hidden">
        <div className="flex w-max animate-marquee will-change-transform">
          {renderSet("a")}
          {renderSet("b", true)}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-16 sm:w-28 bg-gradient-to-r from-cream to-transparent" />
        <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-16 sm:w-28 bg-gradient-to-l from-cream to-transparent" />
      </div>
    </section>
  );
}
