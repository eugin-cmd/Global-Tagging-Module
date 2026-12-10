# Tag Module — prototype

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

## The rest of the module

The animal page is one place tags are used. Three more screens, built from the
Figma journey (section `1994:32828`), cover where the vocabulary is browsed and kept:

- **My Tags Hub**: public tags by entity type and category, and your private tags.
  Tapping a tag lists every entity carrying it, with an Info tab and Roles Notified.
- **Tags Master**: all public tags by category, and the categories themselves.
  An admin can create tags and create, rename and delete categories.
- **Create New Tag** takes one or more entity types and can add a category in place.

Open them from the animal page's **⋮** menu, or with **Where you are** beside the
phone. Taps there are not counted: the ledger measures tagging on the animal page.

Only Shera is a real page. Other entities, counts, roles and dates are placeholders.

## Tests

    node tools/smoke.mjs

Clicks through every flow in a headless Chrome. Needs Node 22+ and Chrome, nothing
else. `SHOTS=some/dir node tools/smoke.mjs` also saves a screenshot of each screen.

## Notes for anyone poking at it

- State persists in `localStorage` under `antz-tagging-v4`. **Reset** clears it.
- Tag usage is real: the quick-add row re-ranks by frequency warmed by recency,
  so it changes as you use it.
- Seeded usage counts make the row meaningful on first load; a cold user falls back
  to the shared vocabulary.

See `docs/design.md` for the reasoning.
