import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { postPath, posts } from "@/lib/blog";

/**
 * "Sakhar guides" on the home page: plain, server-rendered text links.
 *
 * Search Console on 2 Dec 2026 showed the pillar as "Discovered – currently
 * not indexed" (never crawled) and about twenty posts with no impressions at
 * all. The home page is the page Google fetches most, so this gives those
 * posts a direct path from it. The pillar leads; the rest are posts with no
 * impressions that the home page did not already link to (yomari, Maghe
 * Sankranti food and the purity tests are in "From the journal" above).
 *
 * Each anchor is the topic the post answers, matching its main keyword, so
 * the link says what is behind it. Slugs are checked against the journal, so
 * a retired post drops out rather than becoming a 404.
 */
const GUIDES: { slug: string; anchor: string }[] = [
  { slug: "himalayan-jaggery-sankhuwasabha", anchor: "Sankhuwasabha sakhar: how hill jaggery is made" },
  { slug: "is-jaggery-safe-for-diabetics", anchor: "Is jaggery good for diabetics?" },
  { slug: "jaggery-powder-vs-block", anchor: "Jaggery powder vs block: which to buy" },
  { slug: "jaggery-in-winter", anchor: "Does jaggery keep you warm in winter?" },
  { slug: "jaggery-in-pregnancy", anchor: "Is jaggery safe in pregnancy?" },
  { slug: "gud-vs-misri", anchor: "Gud vs misri: the difference" },
];

export default function GuidesSection() {
  const guides = GUIDES.flatMap(({ slug, anchor }) => {
    const post = posts.find((p) => p.slug === slug && p.lang !== "ne");
    return post ? [{ href: postPath(post), anchor }] : [];
  });
  if (guides.length === 0) return null;

  return (
    <section
      aria-label="Sakhar guides"
      className="relative pb-20 sm:pb-24 px-5 sm:px-8 lg:px-12 bg-cream"
    >
      <div className="relative max-w-7xl mx-auto border-t border-jaggery/10 pt-10 sm:pt-12">
        <div className="flex items-center gap-2.5 mb-6">
          <span className="w-6 h-px bg-caramel" />
          <h2 className="label-caps text-caramel-deep text-[12px]">Sakhar guides</h2>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-1">
          {guides.map(({ href, anchor }) => (
            <li key={href}>
              <Link
                href={href}
                className="group flex items-center justify-between gap-4 py-3.5 border-b border-jaggery/10 text-jaggery text-[17px] hover:text-grove transition-colors"
              >
                <span>{anchor}</span>
                <ArrowRight className="w-4 h-4 shrink-0 text-jaggery/40 group-hover:text-grove group-hover:translate-x-0.5 transition-all" strokeWidth={1.75} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
