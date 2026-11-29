import content from "@/data/content.json";
import { BLOG_ENABLED, posts as blog, postPath } from "@/lib/blog";
import { SITE, SITE_URL as BASE_URL, STORY, freeDeliveryLine } from "@/lib/site";

// Prerender at build time and serve as a static, CDN-cacheable asset.
export const dynamic = "force-static";

/**
 * /llms.txt — a curated, machine-readable map of the site for LLMs and answer
 * engines (the emerging llmstxt.org standard). Generated from the same data
 * the site renders, so it stays in sync. Served as markdown.
 */
export async function GET() {
  const products = content.products
    .map(
      (p) =>
        `- [${p.name}](${BASE_URL}/products/${p.slug}): ${p.description}`,
    )
    .join("\n");

  // Pointing an answer engine at a blog that has no posts is worse than
  // omitting it — both the section and the /blog link drop out while empty.
  const guides = BLOG_ENABLED
    ? `\n## Guides\n${blog
        .map(
          (post) =>
            `- [${post.title}](${BASE_URL}${postPath(post)}): ${post.description}`,
        )
        .join("\n")}\n`
    : "";

  const blogLink = BLOG_ENABLED
    ? `\n- [Blog](${BASE_URL}/blog): guides on jaggery, health and sourcing.`
    : "";

  const body = `# SakharSansar

> ${content.brand.tagline}. SakharSansar makes 100% organic, chemical-free Himalayan jaggery (sakhar/gur), wood-fired in Sankhuwasabha, Koshi Province, Nepal. ${STORY.summary} Sold direct, with no middleman.

## Key facts
- Product: pure, unrefined jaggery (sakhar) with no bleach, no sulphur, no anti-caking agents, no artificial colour.
- Origin: Sankhuwasabha, Koshi Province, Nepal (Himalayan foothills near the Arun river and Makalu peaks).
- Method: sugarcane juice slow-reduced over open wood fire in an iron kadhai, set in wooden moulds.
- Made by: Rashmita Bhandari, who founded SakharSansar in ${STORY.founded} and makes the sakhar herself.
- Cane from: ${STORY.households} farming families across ${STORY.villages} villages, paid above market for chemical-free cane.
- Forms sold: 1kg sakhar blocks, 250g sakhar powder, and 100g mixed dry fruits coated in sakhar.

## Pages
- [Home](${BASE_URL}/): brand overview and bestsellers.
- [Shop](${BASE_URL}/shop): full product range.
- [Our Story](${BASE_URL}/our-story): origin, farmers, craft and chemical-free promise.${blogLink}
- [Contact](${BASE_URL}/contact): retail (B2C) orders and wholesale (B2B) enquiries.

## Products
${products}
${guides}
## Policies
- [Shipping Policy](${BASE_URL}/shipping-policy)
- [Refund Policy](${BASE_URL}/refund-policy)
- [Privacy Policy](${BASE_URL}/privacy-policy)
- [Terms](${BASE_URL}/terms)

## Contact
- Email: ${SITE.email}
- Phone / WhatsApp: ${SITE.phone}
- Location: ${SITE.address.street}, ${SITE.address.locality}, ${SITE.address.region}, Nepal (office and dispatch); jaggery made in ${SITE.origin.locality}, ${SITE.origin.region}.
- Ships: pan-Nepal. ${freeDeliveryLine()} Outside the valley, delivery is always charged.
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
