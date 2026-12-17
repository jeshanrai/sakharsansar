import type { Metadata, Viewport } from "next";
import { EmailOffStart, EmailOffEnd } from "@/components/ui/EmailOff";
import { Inter, Fraunces, Tiro_Devanagari_Hindi, Fredoka, Gochi_Hand } from "next/font/google";
import "./globals.css";
import PromoBar from "@/components/layout/PromoBar";
import Navbar from "@/components/layout/Navbar";
import FloatingContact from "@/components/layout/FloatingContact";
import OrderDrawerHost from "@/components/layout/OrderDrawerHost";
import JsonLd from "@/components/seo/JsonLd";
import Analytics from "@/components/seo/Analytics";
import { BLOG_ENABLED, translationPaths } from "@/lib/blog";
import { BUILD_ID } from "@/lib/build-id";
import { siteGraphLd } from "@/lib/seo";
import { SITE, SITE_URL } from "@/lib/site";
import { MAGHE_SCRIPT, magheLive } from "@/lib/seasonal";

// Body sans — Söhne-adjacent. Use 400 for body, 500 for emphasis.
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

// Display serif — Fraunces is a variable font. We load the full variable
// axis (covering 300–600 in CSS weight) plus its SOFT axis, which softens
// terminals on display text via `font-variation-settings`.
// Optical sizing (`opsz`) is enabled globally in CSS via `font-optical-sizing`.
//
// WONK was dropped: `.font-wonk` is defined in globals.css but applied nowhere
// in the codebase, and every extra axis is carried in the variable font's
// payload whether or not anything varies along it.
const fraunces = Fraunces({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["SOFT"],
  variable: "--font-fraunces",
  display: "swap",
  // Not preloaded. Normal and italic are two files and the largest two of the
  // five, and nothing in the first screen of the home page is set in Fraunces.
  // Preloaded, they sat in the queue ahead of the hero photograph on every
  // route. With `swap`, headings paint in Georgia and change over when it lands.
  preload: false,
});

// Devanagari serif for "सखर संसार" and other Nepali/Sanskrit accents.
// Tiro Devanagari Hindi was designed by John Hudson with editorial care —
// it shares Fraunces' warm, hand-cut feeling and pairs cleanly with it.
const tiroDevanagari = Tiro_Devanagari_Hindi({
  subsets: ["devanagari", "latin"],
  weight: ["400"],
  // Italic dropped: nothing in the codebase sets it, and each style is its own
  // woff2 download.
  style: ["normal"],
  variable: "--font-tiro",
  display: "swap",
  /**
   * Not preloaded, unlike the other four.
   *
   * next/font preloads by default, and it does so from the root layout — so
   * every one of the thirty-five pages was issuing a `<link rel=preload>` for
   * the Devanagari face, which only three of them render. On a throttled
   * mobile connection those preloads compete for bandwidth with the LCP image,
   * which is the thing actually being waited on.
   *
   * The face is still declared and still applies through the `:lang(ne)` rule
   * in globals.css. With `display: swap` the Nepali pages paint in the
   * fallback for a moment and then settle — the cost lands on three pages
   * instead of thirty-five. This is the font-scoping item in
   * docs/i18n-plan.md §5.
   */
  preload: false,
});

// Display sans for hero/promo treatments — chunky, rounded, sticker-friendly.
const fredoka = Fredoka({
  subsets: ["latin"],
  // 600 is the weight `.font-display` sets by default and 700 is what
  // `font-display font-bold` asks for. 500 was declared and never used.
  weight: ["600", "700"],
  variable: "--font-fredoka",
  display: "swap",
});

// Hand-drawn marker — used for the Our Story page headings to echo the
// playful, hand-lettered tone of the reference design. Upright, even-weight
// print lettering that reads cleanly in all-caps.
const gochiHand = Gochi_Hand({
  subsets: ["latin"],
  weight: ["400"],
  variable: "--font-gochi",
  display: "swap",
});

export const metadata: Metadata = {
  // Every relative URL in page metadata (canonicals, OG images) resolves
  // against this, so the canonical host is declared in exactly one place.
  metadataBase: new URL(SITE_URL),
  title: {
    default: "SakharSansar | Wood-Fired Sakhar from Sankhuwasabha",
    template: "%s | SakharSansar",
  },
  description:
    "Sakhar (Himalayan jaggery), wood-fired with no chemicals added, direct from Sankhuwasabha farmers.",
  applicationName: SITE.name,
  authors: [{ name: SITE.name, url: SITE_URL }],
  creator: SITE.name,
  publisher: SITE.name,
  category: "Food & Beverage",
  formatDetection: { telephone: false },
  alternates: {
    canonical: "/",
    // Advertising a feed that 404s makes readers show a broken subscription,
    // so discovery is tied to the journal actually having posts.
    ...(BLOG_ENABLED
      ? {
          types: {
            "application/rss+xml": [
              { url: "/feed", title: "SakharSansar Journal" },
            ],
          },
        }
      : {}),
  },
  // Defaults every page inherits and may narrow. `images` is deliberately
  // absent — the generated opengraph-image.tsx supplies it sitewide.
  openGraph: {
    type: "website",
    siteName: SITE.name,
    locale: SITE.ogLocale,
    url: SITE_URL,
    title: "SakharSansar | Wood-Fired Sakhar from Sankhuwasabha",
    description: SITE.description,
  },
  twitter: {
    card: "summary_large_image",
    title: "SakharSansar | Wood-Fired Sakhar from Sankhuwasabha",
    description: SITE.description,
  },
  robots: {
    index: true,
    follow: true,
    // Without these, Google caps result snippets and shows only a thumbnail.
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  // Search Console ownership token. It ships in the public HTML by design, so
  // it lives here rather than in the host's env; GOOGLE_SITE_VERIFICATION can
  // still override it if the property is ever re-verified.
  verification: {
    google:
      process.env.GOOGLE_SITE_VERIFICATION ||
      "EMvfP2UCrvxmGFIQCJiDm_Weqyp5ta5fY799Flplfno",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F5EDE0" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1410" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Read once, at render time, which for these static pages is build time.
  // The first build after Maghe Sankranti drops the script and the top-bar
  // notice; see src/lib/seasonal.ts.
  const maghe = magheLive();

  return (
    <html
      lang={SITE.lang}
      // The Maghe head script below writes data-maghe on this element before
      // React hydrates it. Without this, React would warn that the server sent
      // an <html> without the attribute.
      suppressHydrationWarning
      // The font variables sit on <html>, not <body>. globals.css builds its
      // stacks on :root (`--font-sans: var(--font-inter), …`), and a custom
      // property resolves its var() where it is declared — with these on
      // <body>, :root saw no --font-inter, the whole stack was discarded, and
      // every page rendered in the browser's default face.
      className={`${inter.variable} ${fraunces.variable} ${tiroDevanagari.variable} ${fredoka.variable} ${gochiHand.variable} scroll-smooth`}
    >
      <head>
        {/* Preconnect to Google Fonts origin so the font CSS resolves earlier */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/*
          The hero background used to be preloaded here, on every route.

          Two problems. It named the raw file, so the preload fetched the
          original JPEG rather than anything next/image had optimised — the
          browser then downloaded the picture twice on the home page, once for
          the preload and once for the <Image> that actually renders. And it
          ran sitewide, so every policy page, article and product page paid for
          a hero image it never shows.

          HeroSection's <Image priority fetchPriority="high"> already emits a
          correct preload for the pages that need it.
        */}
        {/*
          Which build produced this page.

          Written here rather than through `metadata.other` on purpose: page
          metadata merges shallowly, so any route that later sets `other` for a
          reason of its own would drop this tag and quietly blind the check
          that depends on it. In the layout's own <head> it is unconditional.

          `npm run smoke:build` reads it back off the live site and fails if two
          routes disagree. See scripts/smoke-build.mjs.
        */}
        <meta name="x-build-id" content={BUILD_ID} />
        {/*
          Maghe Sankranti order-by notices: which of the three to show today,
          Nepal time. Inline in the head on purpose, so it runs before the
          body is parsed and no notice flashes or shifts the layout.
          A few hundred bytes, no request. See src/lib/seasonal.ts.
        */}
        {maghe && <script id="maghe-phase" dangerouslySetInnerHTML={{ __html: MAGHE_SCRIPT }} />}
        {/* Publisher + site identity, emitted once for every page so crawlers
            resolve all our Organization references to a single entity. */}
        <JsonLd data={siteGraphLd()} />
      </head>
      <body
        className="font-sans antialiased bg-cream text-jaggery"
      >
        <EmailOffStart />
        <PromoBar maghe={maghe} />
        {/* The pair map is built here, on the server. The switcher inside the
            nav is a client component — it needs the path to know where it is —
            and looking the pair up there would drag blog.json, every article
            body included, into the browser bundle. */}
        <Navbar translations={translationPaths()} blogEnabled={BLOG_ENABLED} />
        {children}
        <FloatingContact />
        <OrderDrawerHost />
        <Analytics />
        <EmailOffEnd />
      </body>
    </html>
  );
}
