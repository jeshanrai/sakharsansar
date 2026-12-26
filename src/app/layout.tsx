import type { Metadata, Viewport } from "next";
import { EmailOffStart, EmailOffEnd } from "@/components/ui/EmailOff";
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
import { fontVariables } from "@/lib/fonts";

// The five typefaces are self-hosted from src/fonts; see src/lib/fonts.ts.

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
      className={`${fontVariables} scroll-smooth`}
    >
      <head>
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
