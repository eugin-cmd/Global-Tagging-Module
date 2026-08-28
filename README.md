# Antz Quick Tagging — prototype

A rebuild of the Antz global tagging flow, aimed at a keeper standing at an
enclosure with one hand free.

Open `index.html` in any browser. No build step, no dependencies, nothing to install.

## What it is

A clickable prototype of a redesigned "add a tag to an entity" flow, built from the
existing Global Tagging Module frames in Figma
(file `VwdgF4OXUt7JuR2DD44esY`, nodes `1991-27288`, `1954-16008`, `1954-16752`, `1954-15620`).

It is throwaway code for settling a design question. It is not production code and
shares nothing with the Antz app.

## The change

| Task | Current build | This prototype |
| --- | --- | --- |
| One common tag | 4 taps, 2 sheets | 1 tap, 0 sheets |
| One rare tag | 4 taps, 2 sheets | 3 taps, 1 sheet |
| Three tags | 12 taps, 6 sheets | 3–5 taps |

The prototype counts your taps live and compares them against the current build,
so the claim is checkable rather than asserted.

## Notes for anyone poking at it

- State persists in `localStorage` under `antz-tagging-v1`. **Reset** clears it.
- Tag usage is real: the quick-add row re-ranks by frequency warmed by recency,
  so it changes as you use it.
- Seeded usage counts make the row meaningful on first load; a cold user falls back
  to the shared vocabulary.

See `docs/design.md` for the reasoning.
