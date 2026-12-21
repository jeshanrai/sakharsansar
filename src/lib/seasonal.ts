import type { Locale } from "@/lib/hreflang";

/**
 * Maghe Sankranti 2027 order-by dates: one schedule, read by every notice.
 *
 * The festival is Friday 15 January 2027. The owner's cut-offs (final, given
 * 21 December 2026, replacing the 31 December / 11 January pair of 17
 * December): outside Kathmandu Valley, order by Monday 11 January 2027;
 * inside it, by Wednesday 13 January 2027. They follow from delivery taking
 * usually a day inside the Valley and about two days outside. There is no
 * special pack and no discount; prices and the delivery rules stay as they
 * are.
 *
 * WHERE IT SHOWS
 *   - the promo bar at the top of every page (PromoBar), dismissible;
 *   - under the order button on the block and powder pages, EN and NE;
 *   - under the header of /shop, /shop/[category] and /ne/shop;
 *   - in the order drawer, above its first and last buttons;
 *     these three also carry the delivery-time line (`MAGHE_DELIVERY`) under
 *     the date line, on the same schedule;
 *   - in posts, wherever the body has a line `:::seasonal maghe` (ArticleBody).
 *
 * HOW THE RIGHT TEXT SHOWS ON THE RIGHT DAY
 * The pages are static, so they cannot know the date they are read on. Every
 * variant is in the HTML, hidden. A few lines of script in the root layout's
 * <head> (`MAGHE_SCRIPT`) run before the page paints, find the phase that
 * holds right now in Nepal time, and write it on <html> as `data-maghe`; CSS
 * in globals.css shows only the matching variant. Nothing shifts once the page
 * has painted, nothing waits on hydration, and a tab left open across a
 * cut-off switches at the cut-off. With no phase (after 15 January, or with
 * JavaScript off) every notice stays hidden and the usual promo bar shows.
 *
 * The cut-offs are Nepal-time midnights written as absolute instants, so a
 * reader abroad sees the Nepal schedule, not their own midnight.
 *
 * Any build after the last cut-off renders none of this: server components
 * ask `magheLive()` and the layout drops the script. Pages built before it
 * keep the markup, hidden, until the next build. Nothing needs changing by
 * hand on 16 January; deleting this file and its callers is tidy-up only.
 */

export type MaghePhase = "a" | "b" | "c";

/** Each phase runs until its `until`, a Nepal-time midnight (UTC+05:45). */
const PHASES: readonly { phase: MaghePhase; until: number }[] = [
  // a: now to Monday 11 January, the last day to order from outside the Valley.
  { phase: "a", until: Date.parse("2027-01-12T00:00:00+05:45") },
  // b: 12 and 13 January; Wednesday 13 January is the Valley's last day.
  { phase: "b", until: Date.parse("2027-01-14T00:00:00+05:45") },
  // c: 14 and 15 January, up to and including Maghe Sankranti itself.
  { phase: "c", until: Date.parse("2027-01-16T00:00:00+05:45") },
];

const END = PHASES[PHASES.length - 1].until;

/** The phase at `now`, or null once the festival is over. */
export function maghePhase(now = Date.now()): MaghePhase | null {
  return PHASES.find((p) => now < p.until)?.phase ?? null;
}

/**
 * Whether anything is left to show. Server components call this at render
 * time, which for these static pages is build time, so the first build after
 * 15 January leaves the notices out of the HTML altogether. Never call it in
 * a client component: the server's answer and the browser's could differ, and
 * that is a hydration error.
 */
export function magheLive(now = Date.now()): boolean {
  return now < END;
}

/**
 * localStorage key holding the phase whose top-bar notice was dismissed.
 * "-v2" since the dates were corrected on 21 December: a reader who closed
 * the 31 December notice sees the corrected one once, rather than keeping
 * the old dates in mind.
 */
export const MAGHE_DISMISS_KEY = "ss-maghe-v2-dismissed";

/**
 * The head script. Inline, render-blocking by design and about 550 bytes:
 * it has to run before first paint or the wrong line would flash. It sets
 * `data-maghe` (the phase) and `data-maghe-bar="off"` (if this phase's top-bar
 * notice was dismissed) on <html>, then sleeps until the next cut-off.
 * setTimeout cannot wait longer than 2^31 ms (24.8 days); a longer gap is
 * left to the next page load.
 */
export const MAGHE_SCRIPT = `(function(){try{var d=document.documentElement,b=${JSON.stringify(
  PHASES.map((p) => [p.phase, p.until]),
)};function s(){var n=Date.now(),p="",w=0,i,x="";for(i=0;i<b.length;i++){if(n<b[i][1]){p=b[i][0];w=b[i][1]-n;break}}if(!p){d.removeAttribute("data-maghe");d.removeAttribute("data-maghe-bar");return}d.setAttribute("data-maghe",p);try{x=localStorage.getItem(${JSON.stringify(
  MAGHE_DISMISS_KEY,
)})}catch(e){}if(x===p)d.setAttribute("data-maghe-bar","off");else d.removeAttribute("data-maghe-bar");if(w<2147483647)setTimeout(s,w+1000)}s()}catch(e){}})();`;

// ─── Copy ──────────────────────────────────────────────────────────────────

type Copy = {
  /** The line: top bar, product pages, /shop and the order drawer. */
  line: string;
  /** The top bar's link to the 1 kg block, while ordering in time is still possible. */
  cta?: string;
  /** The sentence for posts, as [before the link, link text, after the link]. */
  post: readonly [string, string, string];
};

/**
 * The words, per language and phase. On /ne pages the dates are the same
 * Gregorian dates written in Nepali. Bikram Sambat dates are left out on
 * purpose: nothing in the repo converts BS to AD, and a hand-converted date
 * is the kind of figure the house style forbids guessing.
 */
const COPY: Record<Locale, Record<MaghePhase, Copy>> = {
  en: {
    a: {
      line: "Maghe Sankranti orders: outside Kathmandu Valley by 11 January, inside the valley by 13 January.",
      cta: "Order the 1 kg sakhar block",
      post: [
        "For Maghe Sankranti, order your ",
        "1 kg sakhar block",
        " by 11 January if you are outside Kathmandu Valley, or by 13 January inside the valley.",
      ],
    },
    b: {
      line: "Maghe Sankranti: order by 13 January for delivery inside Kathmandu Valley. Outside the valley, new orders arrive after the festival.",
      cta: "Order the 1 kg sakhar block",
      post: [
        "For Maghe Sankranti, order your ",
        "1 kg sakhar block",
        " by 13 January for delivery inside Kathmandu Valley; outside the valley, new orders arrive after the festival.",
      ],
    },
    c: {
      line: "Maghe Sankranti delivery has closed. New orders are delivered after 15 January.",
      post: [
        "Maghe Sankranti delivery has closed, and new orders of our ",
        "1 kg sakhar block",
        " are delivered after 15 January.",
      ],
    },
  },
  ne: {
    a: {
      line: "माघे सङ्क्रान्तिका अर्डर: काठमाडौं उपत्यकाबाहिर ११ जनवरीभित्र, उपत्यकाभित्र १३ जनवरीभित्र।",
      cta: "१ किलोको सख्खर ढिक्का अर्डर गर्नुहोस्",
      post: [
        "माघे सङ्क्रान्तिका लागि ",
        "१ किलोको सख्खर ढिक्का",
        " काठमाडौं उपत्यकाबाहिर ११ जनवरीभित्र, र उपत्यकाभित्र १३ जनवरीभित्र अर्डर गर्नुहोस्।",
      ],
    },
    b: {
      line: "माघे सङ्क्रान्ति: काठमाडौं उपत्यकाभित्र डेलिभरीका लागि १३ जनवरीभित्र अर्डर गर्नुहोस्। उपत्यकाबाहिरका नयाँ अर्डर चाडपछि आइपुग्छन्।",
      cta: "१ किलोको सख्खर ढिक्का अर्डर गर्नुहोस्",
      post: [
        "माघे सङ्क्रान्तिका लागि काठमाडौं उपत्यकाभित्र ",
        "१ किलोको सख्खर ढिक्का",
        " १३ जनवरीभित्र अर्डर गर्नुहोस्; उपत्यकाबाहिरका नयाँ अर्डर भने चाडपछि आइपुग्छन्।",
      ],
    },
    c: {
      line: "माघे सङ्क्रान्तिका लागि डेलिभरी बन्द भयो। नयाँ अर्डर १५ जनवरीपछि डेलिभर हुन्छन्।",
      post: [
        "माघे सङ्क्रान्तिका लागि डेलिभरी बन्द भयो; ",
        "१ किलोको सख्खर ढिक्का",
        "का नयाँ अर्डर १५ जनवरीपछि डेलिभर हुन्छन्।",
      ],
    },
  },
};

/**
 * The delivery-time line under the date line, near the order buttons (product
 * pages, /shop, the order drawer). It is part of the seasonal notice on
 * purpose, shown in all three phases and gone after 15 January: the
 * /shipping-policy page still gives 3–5 business days inside the Valley, and
 * a permanent "next day" claim should wait until that page says the same.
 */
export const MAGHE_DELIVERY: Record<Locale, string> = {
  en: "Delivery: usually next day inside Kathmandu Valley, about 2 days outside.",
  ne: "डेलिभरी: काठमाडौं उपत्यकाभित्र प्रायः भोलिपल्ट, बाहिर करिब २ दिनमा।",
};

export const MAGHE_PHASES: readonly MaghePhase[] = PHASES.map((p) => p.phase);

export function magheCopy(locale: Locale, phase: MaghePhase): Copy {
  return COPY[locale][phase];
}

/** Where every Maghe notice links: the 1 kg block, in the page's language. */
export function magheBlockPath(locale: Locale): string {
  return locale === "ne" ? "/ne/products/organic-jaggery-block" : "/products/organic-jaggery-block";
}

export const MAGHE_DISMISS_LABEL: Record<Locale, string> = {
  en: "Hide the Maghe Sankranti notice",
  ne: "माघे सङ्क्रान्तिको सूचना लुकाउनुहोस्",
};
