# Self-hosted fonts

Variable fonts from the official OFL sources (github.com/google/fonts, `ofl/`), subset with
fonttools to Latin + Latin Extended, combining diacritics (U+0300–036F, tone marks), IPA letters
used by West African languages (ɛ, ɔ, ŋ…), Latin Extended Additional, punctuation and currency
symbols, then compressed to woff2. Licences: `OFL-*.txt` (SIL Open Font License 1.1).

Unicode ranges: `U+0000-036F, U+1D00-1DBF, U+1E00-1EFF, U+2000-206F, U+20A0-20C0, U+2113, U+2122,
U+2191, U+2193, U+2212, U+2215, U+2C60-2C7F, U+A720-A7FF, U+FEFF, U+FFFD`.

Each of the two main faces is split in two files with these ranges (18 December 2026, home page
speed): the **core** (`U+0020-007E, U+00A0-017F, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF,
U+FFFD`: French and English texts), preloaded, and the **extended** part (the rest of the ranges
above), declared with its `unicode-range` and not preloaded: a browser fetches it only for a page
that shows one of its characters. Both made from the files above with `subset-font` (harfbuzz),
woff2, without layout closure (alternate glyphs reachable only through OpenType features, such as
small capitals or old-style figures, are left out; kerning stays). The extended part comes first
in the CSS stacks (`app/globals.css`) and has no fallback face of its own.

| File                                       | Use                                                       |
| ------------------------------------------ | --------------------------------------------------------- |
| `PlusJakartaSans-core.woff2` (26 KB)       | UI (`--font-ui`), preloaded                               |
| `PlusJakartaSans-ext.woff2` (19 KB)        | UI, rare characters, on demand                            |
| `SourceSerif4-SemiBold-core.woff2` (48 KB) | Titles (`--font-doc`), preloaded, not on the editor page  |
| `SourceSerif4-SemiBold-ext.woff2` (33 KB)  | Titles, rare characters, on demand                        |
| `JetBrainsMono.woff2`                      | Code, logs, SMS code boxes (`--font-code`), not preloaded |

The title face is a static instance of the variable Source Serif 4 at weight 600 (the only weight
of the titles), made with `subset-font` (`variationAxes: { wght: 600 }`) on 15 December 2026.
