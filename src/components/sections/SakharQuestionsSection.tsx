import Link from "next/link";
import type { ReactNode } from "react";

/**
 * "Sakhar questions" on the home page: the four "People also ask" questions
 * Google showed for the single word "sakhar" (Dec 2026), answered in two
 * sentences each, server-rendered, with FAQPage markup built from the same
 * text.
 *
 * Answers are written in a tiny link syntax, [label](/path), so the visible
 * copy and the schema text come from one string and cannot drift. The three
 * links go to posts the home page did not already link (the "Sakhar guides"
 * list below covers different ones), so no URL appears twice on the page.
 *
 * Health wording follows docs/blog-house-style.md: sakhar is sugar, the
 * minerals are traces, and nothing here is a medical claim.
 */
export const SAKHAR_QUESTIONS: { q: string; a: string }[] = [
  {
    q: "What is the meaning of sakhar?",
    a: "Sakhar (सखर) is the Nepali name for jaggery: sugarcane juice boiled down over a fire until it sets into a solid brown block, without refining. It is also spelled sakkhar, shakhar or sakar, and in the Terai and India the same thing is called gud (गुड).",
  },
  {
    q: "What do we call sakhar in English?",
    a: "In English, sakhar is jaggery: unrefined cane sugar, set as a hard brown block. Our guide to [sakhar in English](/blog/sakhar-in-english) sorts out the other names, including Marathi, where the word means something else.",
  },
  {
    q: "Is shakkar the same as sugar?",
    a: "Not in Nepal: sakhar, or shakkar, is whole cane juice boiled down and set, while sugar (chini) is refined until only white crystals are left. In Marathi, though, sakhar (साखर) does mean white sugar, and [jaggery vs sugar](/blog/jaggery-vs-sugar) compares the two honestly.",
  },
  {
    q: "Is sakhar good for health?",
    a: "Sakhar is still sugar: it keeps only traces of the minerals refining removes, and in the body it behaves much like sugar (chini). It is a less processed sweetener, not a medicine, as [what the jaggery health claims get wrong](/blog/jaggery-health-claims-truth) explains.",
  },
];

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;

/** The answer as plain text, for the FAQPage schema. */
export function plainAnswer(a: string): string {
  return a.replace(LINK, "$1");
}

function renderAnswer(a: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of a.matchAll(LINK)) {
    out.push(a.slice(last, m.index));
    out.push(
      <Link
        key={m.index}
        href={m[2]}
        className="text-grove underline underline-offset-4 decoration-grove/40 hover:text-jaggery transition-colors"
      >
        {m[1]}
      </Link>,
    );
    last = m.index! + m[0].length;
  }
  out.push(a.slice(last));
  return out;
}

export default function SakharQuestionsSection() {
  return (
    <section
      aria-labelledby="sakhar-questions"
      className="relative pt-4 pb-14 sm:pb-16 px-5 sm:px-8 lg:px-12 bg-cream"
    >
      <div className="relative max-w-7xl mx-auto border-t border-jaggery/10 pt-10 sm:pt-12">
        <div className="flex items-center gap-2.5 mb-6">
          <span className="w-6 h-px bg-caramel" />
          <h2 id="sakhar-questions" className="label-caps text-caramel-deep text-[12px]">
            Sakhar questions
          </h2>
        </div>
        <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
          {SAKHAR_QUESTIONS.map(({ q, a }) => (
            <div key={q}>
              <dt className="font-serif text-[20px] text-jaggery leading-snug">{q}</dt>
              <dd className="mt-2 text-jaggery/75 text-[16px] leading-relaxed">{renderAnswer(a)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
