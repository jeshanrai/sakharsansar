# Fonts

The site's five typefaces, self-hosted. They are loaded by `src/lib/fonts.ts`
with `next/font/local`, so a build never downloads a font.

Each `.woff2` is the file Google Fonts served for one character range of the
font (the same bytes `next/font/google` used to fetch at build time, taken from
the 25 Dec 2026 build). Only the ranges the site's text uses are kept:

| Font | Ranges | Licence |
|---|---|---|
| Inter (variable, 400–600) | latin, latin-ext | [OFL-inter.txt](OFL-inter.txt) |
| Fraunces (variable, 100–900, SOFT axis; roman + italic) | latin, latin-ext | [OFL-fraunces.txt](OFL-fraunces.txt) |
| Tiro Devanagari Hindi (400) | devanagari, latin, latin-ext | [OFL-tiro-devanagari-hindi.txt](OFL-tiro-devanagari-hindi.txt) |
| Fredoka (variable, 600–700) | latin, latin-ext | [OFL-fredoka.txt](OFL-fredoka.txt) |
| Gochi Hand (400) | latin (the only range Google ships) | [OFL-gochi-hand.txt](OFL-gochi-hand.txt) |

All five are under the SIL Open Font License 1.1.

To add a range or a weight, take the file from Google Fonts' CSS
(`https://fonts.googleapis.com/css2?family=…`), add it here, and give it its
own `localFont` call with that range's `unicode-range` in `src/lib/fonts.ts`
and a place in the matching stack in `src/app/globals.css`.
