import localFont from "next/font/local";

/**
 * The site's five typefaces, served from this repo (src/fonts/).
 *
 * They came from next/font/google, which downloads them from Google at every
 * build. On 24–25 Dec 2026 Google began answering about one request in five
 * with `l/font?kit=…&skey=…` URLs that Turbopack cannot parse ("next/font/google
 * queries have exactly one entry"), so builds failed at random: two Vercel
 * deploys and one local build. A build now never leaves the machine for a font.
 *
 * The files are the ones next/font/google fetched, byte for byte, so nothing
 * looks different. Google splits each font into character ranges; only the
 * ranges the site's text uses are kept: latin, latin-ext (ā, ś, ō in
 * /blog/himalayan-jaggery-sankhuwasabha) and Devanagari for Tiro. The
 * Cyrillic, Greek, Vietnamese and Hebrew files were never used.
 *
 * Why so many calls: next/font/local gives every file in one call the same
 * @font-face descriptors, so one call cannot give each range its own
 * unicode-range. Each range is its own call, and the stacks in globals.css
 * list the extra ranges before the main one. A browser then fetches a range
 * only when the page has a character in it, exactly as with Google's CSS.
 *
 * No call generates a fallback. next/font/local would work the metrics out
 * from these subset files and get them a little wrong (Fraunces came out at
 * 126.7% size-adjust against Google's 115.5%), so the "… Fallback" faces in
 * globals.css carry next/font/google's own numbers, and every stack lists its
 * fallback after all of its ranges.
 *
 * next/font only accepts literal options, so the ranges are written out in
 * every call rather than shared from a constant.
 *
 * Preloading matches what next/font/google did: the latin files of Inter,
 * Fredoka and Gochi Hand are preloaded; Fraunces, Tiro and every extra range
 * are not (see the Tiro note in docs/i18n-plan.md §5).
 */

// ── Inter: body and UI ─────────────────────────────────────────────────────
const inter = localFont({
  src: "../fonts/inter-latin.woff2",
  weight: "400 600",
  style: "normal",
  variable: "--font-inter",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const interExt = localFont({
  src: "../fonts/inter-latin-ext.woff2",
  weight: "400 600",
  style: "normal",
  variable: "--font-inter-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// ── Fraunces: serif, editorial (variable, with the SOFT axis) ──────────────
const fraunces = localFont({
  src: [
    { path: "../fonts/fraunces-latin.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-italic-latin.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-fraunces",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const frauncesExt = localFont({
  src: [
    { path: "../fonts/fraunces-latin-ext.woff2", weight: "100 900", style: "normal" },
    { path: "../fonts/fraunces-italic-latin-ext.woff2", weight: "100 900", style: "italic" },
  ],
  variable: "--font-fraunces-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// ── Tiro Devanagari Hindi: Nepali pages (:lang(ne) in globals.css) ─────────
const tiro = localFont({
  src: "../fonts/tiro-devanagari-hindi-latin.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-tiro",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const tiroDevanagari = localFont({
  src: "../fonts/tiro-devanagari-hindi-devanagari.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-tiro-deva",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0900-097F, U+1CD0-1CF4, U+1CF7-1CF9, U+200C-200D, U+20A8, U+20B9, U+20F0, U+25CC, U+A830-A839, U+A8E0-A8FF, U+11B00-11B0A",
    },
  ],
});

const tiroExt = localFont({
  src: "../fonts/tiro-devanagari-hindi-latin-ext.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-tiro-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// ── Fredoka: rounded display (variable) ────────────────────────────────────
const fredoka = localFont({
  src: "../fonts/fredoka-latin.woff2",
  weight: "600 700",
  style: "normal",
  variable: "--font-fredoka",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const fredokaExt = localFont({
  src: "../fonts/fredoka-latin-ext.woff2",
  weight: "600 700",
  style: "normal",
  variable: "--font-fredoka-ext",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

// ── Gochi Hand: marker headings (Google only ships a latin range) ─────────
const gochiHand = localFont({
  src: "../fonts/gochi-hand-latin.woff2",
  weight: "400",
  style: "normal",
  variable: "--font-gochi",
  display: "swap",
  adjustFontFallback: false,
  fallback: [],
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

/** Every font's CSS variable, for the <html> className. */
export const fontVariables = [
  inter,
  interExt,
  fraunces,
  frauncesExt,
  tiro,
  tiroDevanagari,
  tiroExt,
  fredoka,
  fredokaExt,
  gochiHand,
]
  .map((f) => f.variable)
  .join(" ");
