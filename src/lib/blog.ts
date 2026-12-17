import blogData from "@/data/blog.json";
// Pure helpers live in blog-format.ts so a client component can import them
// without dragging this file's 156 KB JSON along. Re-exported here so every
// existing server-side import path keeps working.
export {
  postPath,
  postLocale,
  formatPostDate,
  type PostRef,
} from "./blog-format";
import { postPath } from "./blog-format";
import { DEFAULT_LOCALE, type Locale } from "./hreflang";
import { pagePairs } from "./locale-paths";

/**
 * The journal, and whether it currently has anything in it.
 *
 * Every place that surfaces the blog — the nav, the footer, the sitemap, the
 * RSS feed, llms.txt, the /blog route itself — keys off `BLOG_ENABLED` below.
 * With no posts the section disappears from the site and from search engines
 * entirely; add a post to `src/data/blog.json` and it all reappears on the
 * next build with no code changes. The temporary /blog redirect in
 * `next.config.ts` lifts itself the same way.
 *
 * The one thing that does not self-heal is the redirect block covering the
 * three retired slugs — see the note in `next.config.ts`.
 *
 * Post bodies are markdown-ish; `src/lib/article.ts` parses them, and the
 * page derives its HowTo and FAQ structured data from the same blocks it
 * renders.
 */

export interface BlogPost {
  slug: string;
  /** On-page H1. Free to be longer and more human than the title tag. */
  title: string;
  /**
   * Title tag, when it needs to differ from the H1 — set it where the H1 runs
   * past ~45 characters, since the layout template appends "| SakharSansar".
   * Used verbatim (no brand suffix), so keep it under 60 characters.
   */
  seoTitle?: string;
  /** Rendered as the lede under the H1, and the meta description by default. */
  description: string;
  /**
   * Meta description, when the result line needs to sell the click rather
   * than restate the lede. 140 to 155 characters.
   */
  metaDescription?: string;
  content: string;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  /** ISO date of the last substantive edit. Feeds `dateModified`. */
  updated?: string;
  author: string;
  authorRole?: string;
  /** Two lines: who they are and why they can speak to this. An E-E-A-T signal. */
  authorBio?: string;
  authorImage?: string;
  image: string;
  /** Hero alt text. Falls back to the title, which is rarely descriptive enough. */
  imageAlt?: string;
  /**
   * Set when the hero is someone else's photograph used under an open licence.
   * CC BY and CC BY-SA both require a visible credit naming the author, the
   * licence and the source; it renders directly under the hero. Our own
   * photographs leave this unset.
   */
  imageCredit?: {
    author: string;
    /** e.g. "CC BY-SA 4.0" */
    license: string;
    licenseUrl: string;
    /** The file's page on Wikimedia Commons, or wherever it was published. */
    source: string;
    /** Where it was taken, when that is not obvious and matters to the reader. */
    note?: string;
  };
  tags: string[];
  /**
   * One of our TikToks, shown under the hero with VideoObject markup. Only our
   * own videos: the page credits nobody else's.
   */
  video?: {
    tiktokId: string;
    title: string;
    description: string;
    /** Our copy of the thumbnail, under public/video/. */
    thumbnail: string;
  };
  /**
   * BCP-47 language of the body, when it is not the site default. The Nepali
   * posts set "ne" so the rendered `<article lang>`, the `inLanguage` in the
   * schema and the hreflang pair all agree — without it Google reads a
   * Devanagari page as badly written English and ranks it accordingly.
   */
  lang?: string;
  /**
   * The same topic written in another language, as a slug in this journal.
   * Declared on BOTH posts of a pair; the page turns it into reciprocal
   * hreflang links, which is what stops the two being read as duplicates.
   */
  translationOf?: string;
  /**
   * Consumables and equipment for a post whose H2s are numbered tests, feeding
   * HowTo schema. Per-post because these were once hardcoded to the iodine
   * purity test and would have been attached to any post that grew a
   * "Test 1:" heading.
   */
  howTo?: { supplies?: string[]; tools?: string[]; totalTime?: string };
  /**
   * Present only on a recipe post. The ingredients and steps come from the
   * prose (see `recipeParts`); these are the facts the prose cannot carry.
   */
  recipe?: {
    prepTime?: string;
    cookTime?: string;
    totalTime?: string;
    recipeYield?: string;
    recipeCategory?: string;
    recipeCuisine?: string;
    /** The hero cropped 16:9, 4:3 and 1:1, for the recipe carousel. */
    images?: string[];
    /** What someone types to find the dish. Without this the schema falls back
     *  to the post's tags, which are our category names, not search terms. */
    keywords?: string[];
  };
  /**
   * The quick-answer box under the H1, for a reader who came for one fact.
   *
   * On a recipe post it shows the total time and the yield from `recipe`, this
   * one-line ingredient list and a link down to the Ingredients heading. On
   * any other post it shows `answer` alone. Written in the post's language:
   * `recipe.recipeYield` is schema, and stays in English digits on the Nepali
   * recipes because that is what Google parses, so those set `yield` for the
   * reader.
   */
  quickAnswer?: {
    /** Recipe posts: every ingredient, in one line. */
    ingredients?: string;
    /** Recipe posts: what the batch makes, when `recipe.recipeYield` will not do. */
    yield?: string;
    /**
     * Recipe posts with waiting in them (soaking, resting, setting): how the
     * total splits, e.g. "50 min at the stove, then setting". Shown after
     * "about" and the total, which still comes from `recipe.totalTime`, so the
     * number cannot drift from the schema. That total includes the waiting,
     * at the recipe's own figure (the middle of a range).
     */
    timeNote?: string;
    /** Other posts: the answer in one line. `[label](/path)` links allowed. */
    answer?: string;
  };
}



/** The English half of the journal — what /blog lists and renders. */
export function englishPosts(): BlogPost[] {
  return postsIn("en");
}

/** The Nepali half — what /ne/blog renders. */
export function nepaliPosts(): BlogPost[] {
  return postsIn("ne");
}

export const posts: BlogPost[] = blogData as BlogPost[];

/** The other half of a translation pair, if this post declares one. */
export function translationPair(slug: string): BlogPost | undefined {
  const current = posts.find((p) => p.slug === slug);
  if (!current?.translationOf) return undefined;
  return posts.find((p) => p.slug === current.translationOf);
}

/**
 * Every translated page, as a path → counterpart-path map.
 *
 * Exists so the language switcher can be a client component without pulling
 * blog.json into the browser bundle. The root layout computes this on the
 * server — it is three entries of two short strings — and passes it down;
 * importing `posts` into a client component instead would ship every article's
 * full body to every visitor.
 *
 * `translationOf` is declared on both halves of a pair, so both directions
 * fall out of one pass. A post with no counterpart simply is not in the map,
 * which is what the switcher keys off to render nothing.
 */
export function translationPaths(): Record<string, string> {
  // The mirrored pages (home, shop, products, wholesale, journal index) first;
  // the article pairs below are editorial and come from blog.json.
  const map: Record<string, string> = pagePairs();
  for (const post of posts) {
    if (!post.translationOf) continue;
    const pair = posts.find((p) => p.slug === post.translationOf);
    if (pair) map[postPath(post)] = postPath(pair);
  }
  return map;
}

/** True once there is at least one post to show. */
export const BLOG_ENABLED = posts.length > 0;

/** Newest first — the order the index and the feed both want. */
/**
 * How many articles one page of the journal holds.
 *
 * The index rendered every post ever published, which is fine at ten and a
 * wall at fifty: one page carrying the whole archive gets slower with every
 * post, dilutes what any single URL is about, and gives a crawler one enormous
 * document instead of several focused ones.
 *
 * Twelve rather than six, because at ten posts a smaller page would split the
 * journal in two for no reason and put half of it a click further from the
 * home page. With the archive under this, `pageCount()` returns 1 and no
 * /blog/page/N route is generated at all — the split happens by itself on the
 * day the thirteenth post lands.
 */
export const POSTS_PER_PAGE = 12;

/**
 * How many pages the journal currently needs, in one language. Always at least 1.
 *
 * Counted per locale because the two journals paginate independently — see
 * `sortedPosts`. Counting both together sized the English pagination by the
 * Nepali archive as well, which would have split /blog a post or three early.
 */
export function pageCount(locale: Locale = DEFAULT_LOCALE): number {
  return Math.max(1, Math.ceil(postsIn(locale).length / POSTS_PER_PAGE));
}

/** The slice of the archive shown on page `n` (1-based), newest first. */
export function postsOnPage(n: number, locale: Locale = DEFAULT_LOCALE): BlogPost[] {
  const start = (n - 1) * POSTS_PER_PAGE;
  return sortedPosts(locale).slice(start, start + POSTS_PER_PAGE);
}

/**
 * The journal in one language, newest first.
 *
 * Defaults to English because every surface that calls it — /blog, the
 * paginated pages, the RSS feed, the author page, the Blog schema — is an
 * English page. It used to return every post regardless of language, which put
 * three Devanagari cards among the English ones on /blog and in the feed: one
 * URL serving two languages, which is the shape Google is least able to
 * classify and a reader is least able to use. The Nepali half is reachable by
 * passing "ne", which is what /ne/blog will call when it is built.
 */
export function sortedPosts(locale: Locale = DEFAULT_LOCALE): BlogPost[] {
  return [...postsIn(locale)].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
}

/** Every post written in `locale`. A post with no `lang` is English. */
export function postsIn(locale: Locale): BlogPost[] {
  return posts.filter((p) => (p.lang ?? "en") === locale);
}

/**
 * The posts to offer at the foot of `slug`, most relevant first.
 *
 * Ranked by how many tags they share with the current post, then by recency.
 * The previous rule — take the first two posts in file order — pointed every
 * article at the same two pages no matter what it was about, which wastes the
 * strongest internal links on the site: the ones a reader who finished the
 * article is most likely to follow. Tag overlap is a blunt relevance measure,
 * but it is the one the posts already carry, and it costs nothing to keep
 * accurate.
 *
 * Falls back to the newest posts if the slug is unknown, so a caller can never
 * end up with an empty rail.
 */
export function relatedPosts(slug: string, limit = 2): BlogPost[] {
  const current = posts.find((p) => p.slug === slug);
  if (!current) return sortedPosts().slice(0, limit);

  const tags = new Set(current.tags);

  return posts
    // Same language only. "Keep reading" on the Nepali articles offered two
    // English ones — a reader who chose Devanagari was sent back to English at
    // the first link out of the page, which is where a bilingual site loses
    // people. A locale with fewer than `limit` articles simply shows fewer;
    // padding the list with the other language is the bug, not the shortfall.
    .filter((p) => p.slug !== slug && (p.lang ?? "en") === (current.lang ?? "en"))
    .map((post) => ({
      post,
      shared: post.tags.filter((t) => tags.has(t)).length,
    }))
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        new Date(b.post.date).getTime() - new Date(a.post.date).getTime(),
    )
    .slice(0, limit)
    .map((scored) => scored.post);
}


