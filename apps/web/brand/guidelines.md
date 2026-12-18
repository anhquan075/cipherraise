# CipherRaise logo guidelines

## 1. The logo
- **Idea:** a ring opens just wide enough to hold one square block. Many contributions stay encrypted; the one block is the aggregate total that gets revealed. It does not mean the wallets are anonymous, and no use of the logo should imply that.
- **Versions:** horizontal (primary), stacked, symbol only, wordmark only. A separate small-size cut of the symbol is used below 32 px.
- **Wordmark:** Geologica, weight 400, sharpness 100, set as outlines (never retype it). Geologica is licensed under the SIL Open Font License, which allows use in a logo.

## 2. Files (all in `apps/web/brand/`)
| Need | File |
|---|---|
| Masters (gold on dark) | `cipherraise-symbol.svg`, `-horizontal.svg`, `-stacked.svg`, `-wordmark.svg` |
| Small-size symbol | `cipherraise-symbol-small.svg` |
| Black, white, gold one-colour, PNGs | `kit/symbol`, `kit/horizontal`, `kit/stacked`, `kit/wordmark` |
| Favicon and app icons | `kit/symbol/favicon.ico`, `favicon.svg`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `maskable-512.png` (already copied to `apps/web/public`) |
| Presentation board | `presentation-board.html`, `kit/board/slide-01..10.png` |
| Earlier concepts | `concepts/` |

## 3. Clear space
Keep a clear zone of **1 × the revealed block** (the small square in the symbol) on every side. The zone scales with the logo.

## 4. Minimum size
| Version | Screen |
|---|---|
| Horizontal | 120 px wide |
| Stacked | 72 px wide |
| Symbol | 16 px, using `cipherraise-symbol-small.svg` / the favicon files |

## 5. Colour
| Name | HEX | RGB | Use |
|---|---|---|---|
| Gold | `#F4C929` | 244, 201, 41 | The mark, on dark grounds |
| Graphite | `#0B0906` | 11, 9, 6 | Ground and the favicon tile |
| Ink | `#F0EEEA` | 240, 238, 234 | The wordmark on dark |

Print values (CMYK, Pantone) are not set yet: proof them against a printed swatch before ordering anything.

**Approved pairs:** gold mark and ink wordmark on graphite; the black version on white or light grounds; the white version on photos or on graphite. Do not use the gold version on a light ground, where its contrast is too low.

## 6. Typography
One family, Geologica (SIL Open Font License; licence text in `public/fonts/GEOLOGICA-OFL.txt`). Served as a 19 KB Latin subset with the weight axis limited to 300 to 500 and sharpness fixed at 100, with a metric-matched Arial stand-in so text does not jump when the font loads. Cyrillic, Greek and Vietnamese are not included; add those subsets before localising.

| Role | Token | Size | Line height | Weight |
|---|---|---|---|---|
| Hero | `--text-hero` | 44 to 88 px, fluid | 1.0 | 300 |
| Section heading | `--text-section` | 24 to 32 px, fluid | 1.2 | 300 |
| Page title | `--text-display` | 32 to 44 px, fluid | 1.1 | 300 |
| Hero lede | `--text-hero-lede` | 18 to 22 px, fluid | 1.45 | 400 |
| Title, lead | `--text-title`, `--text-lead` | 20 px, 18 px | 1.2 to 1.55 | 400 |
| Body | `--text-body` | 16 px | 1.55 | 400 |
| Label | `--text-label` | 14 px | 1.4 | 500 |
| Caption | `--text-caption` | 12 px | 1.4 | 400 |

Numbers that line up use tabular figures. Body measure is capped near 60 characters.

## 7. Don'ts
Don't stretch or squash. Don't recolour outside the palette. Don't rotate. Don't add shadows, outlines, gradients or glow. Don't move the block out of the opening or resize it relative to the ring. Don't retype the wordmark. Don't use the large symbol below 32 px; use the small cut.

## 8. Partner marks
The footer's "Built with" column shows partner logos so visitors can see what the product runs on. The marks belong to their owners and appear only to identify the technology. They are used as supplied, unmodified, and hosted from `public/partners/` (BNB Chain's page bans hotlinking).

| Partner | File | Source | Terms to keep |
|---|---|---|---|
| Flap | inline `FlapMark` component | Flap media kit, docs.flap.sh/en/flap/v2/media-kit | Lime `#D0FF00` on dark; JetBrains Mono for the name; marks identify the launch platform only. |
| Zama | `powered-by-zama-dark.svg` | Zama brand kit, zama.org/zama-brand-kit, "Powered by Zama" set for dark backgrounds | Brand kit is for press, partners and approved use. Do not change proportions, colours or spacing. |
| BNB Chain | `bnb-chain-logo-yellow.svg` | bnbchain.org/en/brand-guidelines | Yellow logo on dark; keep to "Building on" or "Powered by" wording; never "Official" or "Partnering" unless cleared; minimum 97 px wide for the horizontal lockup; no outline, shadow or recolour. |
| Pancake | `pancake-logo-colored-white.svg` | docs.pancake.xyz brand page, logo pack | Do not modify; do not imply endorsement. The project was renamed from PancakeSwap to Pancake in November 2026. |

Sponsor permission: the project owner reports that these partners allow logo use as a sponsor. That permission was given outside this repository, so keep the written approval with the project records. BNB Chain asks projects to seek approval and describe the intended use.

## 9. Open items
- No trademark search has been done. Run a professional search before launch.
- Print colour values and a print-ready PDF or EPS master are not produced yet.
- `#F4C929` is the sRGB value of the site's `--color-accent` token (`oklch(85% 0.165 92)`). If the token changes, regenerate the kit.
