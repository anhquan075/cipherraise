# UX/AX review: CipherRaise Create, Wallet, Visibility (and shared header) — 2026-12-18

## Verdict
The three pages were already structurally sound after the workbench redesign. The biggest gaps were small but real: every route shared the home page's tab title, the phone header collided with the page content and the hero, and Create hid its deploy action below a long form. All Must and Should items below are done and verified. Mode: `--auto`, one round.

## Scope and environment
- Pages: `/create`, `/wallet`, `/visible`; the shared header, the hero buttons and the Sandbox transport bar were fixed after the user reported phone defects.
- Dev server: the user's, `http://127.0.0.1:5173` (reused, not started or stopped by this review).
- Could not run: the discovery scan against a production origin (none exists yet; the dev server answers every path with the SPA shell, so `robots.txt` and `sitemap.xml` report as missing). Puppeteer-based Hallmark render tier (not installed).

## Baseline evidence
Screenshots in `261218-1351-enhance-ux-ax-create-wallet-visible/round-1/` (`*-before.png`, `*-after.png`, 1440, 768 and 375 wide for each page).
Baseline scan: 4 errors (robots, sitemap, og:image, no server-rendered content), 8 warnings (canonical, Open Graph, Twitter card, JSON-LD, llms files).

## Scores (0–3, baseline → after)
| Area | Score | Evidence |
|---|---|---|
| First impression | 3 → 3 | Clear h1 and one-line purpose on each page. |
| Brand recall | 3 → 3 | Gold-on-graphite system, unchanged. |
| Content punch | 2 → 3 | Visibility now ends on a next step, with links to the verified raise and the sandbox. |
| Clarity and hierarchy | 2 → 3 | Create preset explained; Wallet says why actions are off. |
| Storytelling | 2 → 2 | Unchanged; the story lives on Home and Raise. |
| Knowledge and trust | 3 → 3 | Privacy honesty rules intact (amounts hidden, addresses public). |
| Motion | 3 → 3 | No new animation; reduced motion verified (0 running animations). |
| Responsive | 1 → 3 | Phone and tablet header fixed; Create deploy bar pinned; no overflow at 320 to 768. |
| Accessibility | 2 → 3 | Page-specific titles, live regions, 44px header targets, labelled Reset. |
| Performance feel | 3 → 3 | Build 7.1s; no new dependencies. |

## Proposals
### P1 — Per-route title and description (Must) — DONE
- Evidence: all routes returned `CipherRaise — Confidential Crowd Launcher…` as the title.
- Change: `usePageMeta` hook; applied to Create, Wallet, Visibility.
- Files: `src/lib/use-page-meta.ts`, `pages/Create.tsx`, `pages/Wallet.tsx`, `pages/Visible.tsx`.
- Acceptance: title is `<page> | CipherRaise` on each route. Measured, passes.

### P2 — Phone and tablet header (Must) — DONE
- Evidence: user screenshot (links wrapped under Connect, focus ring square, hero buttons overlapping "Scroll"); 768px capture showed search over "Wallet" and "Visibility" clipped; scrolled capture showed page text through the bar; targets were 30 to 40px tall.
- Change: two-row bar at ≤56rem (brand, search and Connect on top; five links full width below); solid background; 44px targets; "Connect" shortens its label; hero buttons stacked at equal width; scroll cue hidden below 60rem; hero bottom padding clears "Pause motion"; rounded brand focus ring.
- Files: `styles/app.css`, `styles/home-body.css`, `components/Layout.tsx`.
- Acceptance: no overlaps or overflow on every route at 375x667, 375x812, 360x740, 320x640 (scan output clean apart from the two accepted items below); all header controls measure 44px.

### P3 — Create: pinned deploy bar on phones (Should) — DONE
- Evidence: the summary and Deploy button sat after all three sections, about 4,400px down on a phone.
- Change: sticky bar with "N of 4 ready" and Deploy, shown at ≤60rem only; says "Connect a wallet to deploy" when disabled; the rail's own button is hidden there so only one exists at a time. Preset hint sentence added.
- Acceptance: bar stays within the viewport while the form is on screen (measured: `top 324, bottom 416, viewport 812`).

### P4 — Wallet: say why actions are off (Should) — DONE
- Change: a live hint under the heading ("Connect a wallet…", "Paste a valid cTOKEN address…", "Working on it…"); balance is a polite live region.

### P5 — Visibility: end on a next step (Should) — DONE
- Change: inline link to the verified raise and a closing section with "Open the verified raise" and "Try the 30-second sandbox".

### P6 — Sandbox transport bar and comparator tabs on narrow phones (Should) — DONE
- Evidence: Reset button ran past the screen edge at 360 and 320; comparator tabs overlapped by 4 to 6px.
- Change: the bar fills its row, Play flexes, Reset keeps its icon (named "Reset the walkthrough"); tabs size to content.

### P7 — No-JavaScript message (Could) — DONE
- Change: `<noscript>` paragraph in `index.html` saying what the site is and that it needs JavaScript.

### Not done (Should/Could), with reasons
- Server-rendered content, `robots.txt`, `sitemap.xml`, canonical, Open Graph and Twitter tags, JSON-LD, `llms.txt`, markdown twins: these need a production origin and an owner decision (see unresolved questions). The app is a client-rendered SPA on a testnet; the scan errors are expected against a Vite dev server.
- `DESIGN.md` / `REVIEW.md` / `AGENTS.md` updates: `AGENTS.md` already records the repo invariants; no new durable direction changed beyond what the stylesheet carries.

## DONE contract
1. Must and Should items P1 to P6 meet their checks: yes (above).
2. Discovery scan exits 0: not met. It reports errors that only a production origin can resolve; recorded as an unresolved question.
3. Screenshots at 1440x900, 768x1024 and 375x812 of the changed pages: captured; no horizontal overflow (`scrollWidth` equals `clientWidth` on all nine page and viewport pairs); vision review found no High issue after the header fixes.
4. No rubric area regressed; Responsive moved 1 → 3.
5. Keyboard and reduced motion: first Tab reaches the brand link; reduced motion leaves 0 running animations on `/wallet`.
6. Typecheck passes; Hallmark static lint 0 FAIL, 4 WARN (all present before this work); e2e 17 of 17; build passes.
7. Guidance files: no change needed (see above).
8. Processes: this review started none; the user's tmux dev server was left running.

## Round log
| Round | Proposals done | Checks passing | Regressions fixed | Notes |
|---|---|---|---|---|
| 1 | P1 to P7 | typecheck, lint, e2e 17/17, build, overlap scan | tablet header overlap (found by recapture), see-through bar when scrolling | Header issues reported by the user were folded in. |

## Unresolved questions
- Is there a production origin to run the discovery scan against with `--site-origin`? Until then robots, sitemap, canonical, Open Graph and JSON-LD cannot be verified or added truthfully.
- Should the app get static pre-rendering for the public pages, so crawlers and link previews see real content?
- Two overlap-scan hits remain by design: the comparator tabs overlap by a 2px shared border and scroll sideways on purpose, and the Create bar covers form fields while you scroll past them (standard for a sticky bar).
- `VaultPrism3D.tsx` is unused; deletion was blocked earlier and is left for you to decide.
