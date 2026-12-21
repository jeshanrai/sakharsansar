import Image from "next/image";
import type { Locale } from "@/lib/hreflang";
import { BANK, DELIVERY } from "@/lib/site";

/**
 * Where else the sakhar can be had: on Daraz, and delivered by Nepal Can
 * Move. Confirmed by the owner on 2 Dec 2026 as the only two names. Plus the
 * bank the business holds its account with (owner, 21 Dec 2026).
 *
 * Logos are the brands' own files (Daraz: current 2022 mark via Wikimedia
 * Commons; Nepal Can Move: mark + wordmark from nepalcanmove.com; Laxmi
 * Sunrise: the header logo from laxmisunrise.com), stored in /public/partners.
 * No links: there is no Daraz store URL yet. When one
 * arrives, add `href` here rather than guessing a store address. (The older
 * FindUsSection listed retailers nobody has confirmed and is deliberately not
 * rendered.)
 */
type Brand = "daraz" | "ncm" | "bank";

const COPY = {
  en: {
    region: "Where to find us",
    eyebrow: "Also available",
    items: [
      { brand: "daraz", name: "Daraz", label: "Shop on", note: "Online marketplace" },
      { brand: "ncm", name: DELIVERY.outsideValleyCarrier, label: "Delivered by", note: "Outside Kathmandu Valley" },
      { brand: "bank", name: BANK.name, label: "We bank with", note: "Class 'A' commercial bank" },
    ],
  },
  ne: {
    region: "हामीलाई कहाँ भेट्ने",
    eyebrow: "यहाँ पनि पाइन्छ",
    items: [
      { brand: "daraz", name: "Daraz", label: "किन्नुहोस्", note: "अनलाइन बजार" },
      { brand: "ncm", name: DELIVERY.outsideValleyCarrier, label: "डेलिभरी साझेदार", note: "काठमाडौं उपत्यका बाहिर" },
      { brand: "bank", name: BANK.name, label: "हाम्रो बैंक", note: "'क' वर्गको वाणिज्य बैंक" },
    ],
  },
} as const satisfies Record<Locale, { region: string; eyebrow: string; items: readonly { brand: Brand; name: string; label: string; note: string }[] }>;

function BrandLogo({ brand, name }: { brand: Brand; name: string }) {
  if (brand === "daraz") {
    return <Image src="/partners/daraz.webp" alt={name} width={480} height={213} className="h-9 w-auto" />;
  }
  if (brand === "bank") {
    // h-8 inside an h-9 box: the file is 65 px tall, so 32 px stays sharp on
    // 2x screens, and the box keeps the card as tall as the other two.
    return (
      <span className="flex h-9 items-center">
        <Image src="/partners/laxmi-sunrise-bank.webp" alt={name} width={325} height={65} className="h-8 w-auto" />
      </span>
    );
  }
  return (
    <span className="flex items-center gap-2" role="img" aria-label={name}>
      <Image src="/partners/ncm-mark.webp" alt="" width={158} height={160} className="h-9 w-auto" />
      <Image src="/partners/ncm-wordmark.png" alt="" width={249} height={37} className="h-[18px] w-auto" />
    </span>
  );
}

/** Three names are too few to fill a wide screen, so each loop shows them
 *  twice. Only the very first set is read by screen readers. */
const REPEAT = 2;

export default function AvailableOnSlider({ locale = "en" }: { locale?: Locale }) {
  const copy = locale === "ne" ? COPY.ne : COPY.en;

  const renderSet = (setKey: string, duplicate = false) => (
    <div className="flex items-center shrink-0 py-3" aria-hidden={duplicate || undefined}>
      {Array.from({ length: REPEAT }).flatMap((_, r) =>
        copy.items.map((item) => (
          <div
            key={`${setKey}-${r}-${item.brand}`}
            aria-hidden={(!duplicate && r > 0) || undefined}
            className="flex items-center gap-5 sm:gap-6 mx-3 sm:mx-4 pl-5 pr-6 sm:pl-6 sm:pr-8 py-4 sm:py-5 rounded-2xl bg-white border border-jaggery/10 shadow-[0_1px_2px_rgba(60,30,10,0.04),0_12px_28px_-16px_rgba(60,30,10,0.25)] transition-transform duration-300 hover:-translate-y-0.5"
          >
            <span className="flex flex-col gap-2">
              <span className="label-caps text-jaggery/55 whitespace-nowrap">{item.label}</span>
              <BrandLogo brand={item.brand} name={item.name} />
            </span>
            <span aria-hidden className="self-stretch w-px bg-jaggery/10" />
            <span className="text-sm text-jaggery/70 whitespace-nowrap">{item.note}</span>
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
      <div className="text-center mb-6 sm:mb-8 px-6">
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
