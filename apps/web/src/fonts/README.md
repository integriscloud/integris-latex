# Self-hosted fonts

Variable fonts from the official OFL sources (github.com/google/fonts, `ofl/`), subset with
fonttools to Latin + Latin Extended, combining diacritics (U+0300–036F, tone marks), IPA letters
used by West African languages (ɛ, ɔ, ŋ…), Latin Extended Additional, punctuation and currency
symbols, then compressed to woff2. Licences: `OFL-*.txt` (SIL Open Font License 1.1).

Unicode ranges: `U+0000-036F, U+1D00-1DBF, U+1E00-1EFF, U+2000-206F, U+20A0-20C0, U+2113, U+2122,
U+2191, U+2193, U+2212, U+2215, U+2C60-2C7F, U+A720-A7FF, U+FEFF, U+FFFD`.

| File                          | Use                                                       |
| ----------------------------- | --------------------------------------------------------- |
| `PlusJakartaSans.woff2`       | UI (`--font-ui`)                                          |
| `SourceSerif4-SemiBold.woff2` | Titles (`--font-doc`), not on the editor page             |
| `JetBrainsMono.woff2`         | Code, logs, SMS code boxes (`--font-code`), not preloaded |

`SourceSerif4-SemiBold.woff2` is a static instance of the variable Source Serif 4 at weight 600
(the only weight of the titles), same Unicode ranges, made with harfbuzz through the npm package
`subset-font` (`variationAxes: { wght: 600 }`, woff2) on 15 December 2026: 107 KB instead of
454 KB for the variable roman and italic faces it replaces.
