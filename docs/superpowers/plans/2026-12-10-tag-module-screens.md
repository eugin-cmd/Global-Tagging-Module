# Tag Module Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add My Tags Hub, Tag Entity List, Roles Notified, Tags Master and the category sheets to the prototype, and update Create New Tag, so the whole Tag Module can be clicked through.

**Architecture:** Everything stays in `index.html`: new markup inside `#screen`, new CSS beside the existing blocks, new functions inside the existing IIFE. Full screens are absolutely positioned overlays toggled with `is-open`, like `#createScreen` and `#historyScreen`; a small navigation stack decides which is on top and where Back goes. A dependency-free Node script drives headless Chrome over the DevTools protocol to click through the flows.

**Tech Stack:** HTML, CSS, vanilla ES5-style JS (matching the file), `localStorage`. Tests: Node 22 (built-in `WebSocket`) and the installed Google Chrome.

**Spec:** `docs/superpowers/specs/2026-12-10-tag-module-screens-design.md`

## Global Constraints

- One file, no build step, no dependencies; `index.html` must open from the file system.
- Reuse `.sheet`, `.scrim`, `.subtabs`, `.tgrow` chips, `.card`, `.fld`, `.cta`, the confirm dialog, the filter panel, the toast, `tigerbg`, `ICO` before adding new pieces.
- The add flow on the animal page is not changed.
- Entity types: Animal, Species, Enclosure, Section, Site.
- Categories: General, Health, Medical, Behaviour, Nutrition, Welfare, Environment, Enrichment, Transfer, Breeding, Compliance. General cannot be renamed or deleted.
- Roles: Site Manager, Super Admin, Pharmacists, Veterinarians, Nutritionists, Dietician, Keeper, Curator.
- Taps on the hub, entity list, Tags Master and their sheets do not count in the ledger.
- All user-entered text is escaped with the existing `esc()` before it reaches `innerHTML`.
- Branch `feat/tag-module-screens` off `feat/private-tag-description`.

## Review Focus

1. A category or tag name containing `<`, `&` or quotes is shown literally, never as markup.
2. Category names that differ only by case or surrounding spaces are treated as duplicates.
3. Deleting the category currently selected in Tags Master's tabs falls back to All, and its tags appear under General everywhere.
4. A tag created for types that exclude Animal never appears in the animal page's add sheet, but does appear in the hub under its types.
5. A search that matches nothing shows an empty state on every new list, not a blank area.

---

### Task 1: Smoke harness and baseline

**Files:** Create `tools/smoke.mjs`.

**Interfaces:** Produces `node tools/smoke.mjs [filter]`, exit code 0 on pass. Inside it: `page.click(selector)`, `page.type(selector, text)`, `page.text(selector)`, `page.count(selector)`, `page.eval(js)`, `page.shot(path)`, `page.reload()`, `test(name, fn)`. Each test starts from cleared `localStorage`.

- [ ] Write the harness and one baseline test, `existing add flow still applies a tag`: open the add sheet from the banner `+`, pick the first chip, commit, assert the applied count rose by one and `#tapsNow` is above 0.
- [ ] Run `node tools/smoke.mjs`; expect 1 passed.

### Task 2: Data model

**Files:** Modify `index.html` (constants and `freshState`, `load`, `migrate`, `inEntity`, `submitCreate`).

**Interfaces:** Produces tag fields `entityTypes: string[]`, `createdBy: string`, `createdOn: string`; `state.catMeta: { [name]: { by, on } }`; `KEY = "antz-tagging-v4"`; helpers `tagsInCategory(name) -> tag[]`, `catOf(tag) -> string` (General when unset or missing), `renameCategory(from, to)`, `deleteCategory(name)`, `addCategory(name) -> string|null` (returns an error message or null), `entitiesFor(tag) -> entity[]` with `{ type, name, sub, aaid?, sex?, age?, weight?, site, enclosure, isShera }`, length equal to `taggedCount(tag)`.

- [ ] Tests: `seed has the Figma vocabularies` (11 categories in order, 5 entity types); `every seed public tag has a category that exists`; `deleteCategory moves tags to General`; `addCategory refuses blank, duplicate ignoring case and spaces`; `entitiesFor length equals taggedCount and Shera leads when she carries the tag`. Run and watch them fail.
- [ ] Implement; expose the helpers on `window.__antz` for the tests only. Run until green, with Task 1's test still passing.

### Task 3: Navigation shell and ledger scope

**Files:** Modify `index.html` (rail markup, `#screen` click handler, photo nav buttons).

**Interfaces:** Produces `go(name, params)`, `back()`, where `name` is `"animal" | "hub" | "elist" | "master"`; module screens carry class `mscreen` and `data-screen="<name>"`; rail control `#whereSeg` with `data-where`; menu `#moreMenu` opened by the photo's ⋮ button with items `data-go="hub"` and `data-go="master"`.

- [ ] Tests: `⋮ menu opens the hub and Back returns to the animal page`; `rail control switches screens`; `taps inside a module screen do not move #tapsNow`. Fail first.
- [ ] Implement with empty placeholder screens. Tap counting skips clicks inside `.mscreen` and inside any sheet opened from one.

### Task 4: My Tags Hub

**Files:** Modify `index.html`. Figma `1994:33573`, `1994:33751`.

**Interfaces:** Consumes `go`, `catOf`, `visible`. Produces `renderHub()`, state `hubTab`, `hubType`; chips carry `data-hubtag="<id>"`; filter context `hub`.

- [ ] Tests: `public tab groups Animal tags under category headings and hides empty categories`; `choosing Species swaps the vocabulary`; `private tab lists mine then shared, with no headings`; `search with no match shows the empty state`; `tapping a chip opens the entity list titled with the tag`. Fail first.
- [ ] Implement. FAB: admin opens the Create New Tag screen; keeper opens the add sheet's private tab.

### Task 5: Tag Entity List and Info

**Files:** Modify `index.html`. Figma `1994:33475`, `1994:33398`.

**Interfaces:** Consumes `entitiesFor`, `go`, `back`. Produces `renderElist()`, state `elistTag`, `elistView` (`"entities" | "info"`), `elistType`.

- [ ] Tests: `header count equals the number of cards on All`; `type tabs exist only for types with rows`; `Shera's row opens the animal page and Back returns to the list`; `another row shows the toast`; `Info shows Category, Tag Type and Added by, and Tag Deadline only when Shera carries a scheduled tag`. Fail first.
- [ ] Implement, including the plainer non-animal card and the Site and Enclosure filter.

### Task 6: Roles Notified

**Files:** Modify `index.html` (new sheet `#rolesSheet`, link in `renderDetails`). Figma `1994:34695`.

- [ ] Tests: `Info shows the Roles Notified link only for a public tag with roles`; `the sheet lists the tag's roles with the right count and filters on search`; `Tag Details on the animal page opens the same sheet`. Fail first.
- [ ] Implement.

### Task 7: Tags Master

**Files:** Modify `index.html`. Figma `1994:32872`, `1994:33030`, `1994:33369`.

**Interfaces:** Produces `renderMaster()`, state `masterView` (`"tags" | "cats"`), `masterCat`.

- [ ] Tests: `category tabs show live counts and All equals the public vocabulary size`; `picking a category tab narrows the chips`; `Categories lists all eleven and search narrows them`; `keeper sees no FAB; admin sees it and it expands to two actions`. Fail first.
- [ ] Implement.

### Task 8: Category sheets

**Files:** Modify `index.html`. Figma `1994:32859`, `1994:32832`, `1994:33216`, `1994:33199`, `1994:32845`.

**Interfaces:** Consumes `addCategory`, `renameCategory`, `deleteCategory`, the confirm dialog.

- [ ] Tests: `create adds a row and refuses a duplicate inline`; `details shows real Linked Tags and summed Linked Entities`; `General has no Edit or Delete`; `rename carries its tags`; `delete confirms with Figma's copy, moves tags to General and resets the selected tab`; `a name with markup is shown as text`. Fail first.
- [ ] Implement.

### Task 9: Create New Tag updates

**Files:** Modify `index.html` (`#createScreen`, `openCreate`, `submitCreate`, new `#entitySheet`). Figma `1994:33245`, `1994:33335`.

- [ ] Tests: `Select Entity ticks, Select All and the N Selected count`; `the field shows picked types joined by commas`; `+ on Tag Category creates and selects a category`; `a tag for Enclosure only is absent from the animal add sheet and present in the hub under Enclosure`; `a tag created from Tags Master appears in its category tab`. Fail first.
- [ ] Implement; remove the inline new-category input.

### Task 10: Visual pass and docs

**Files:** Modify `index.html` (rail notes), `README.md`, `docs/design.md`.

- [ ] Screenshot each new screen at the device width and compare against its Figma frame; fix differences in spacing, colour and type.
- [ ] Add the new screens to the rail's "Try it in this order", the README, and a short section in `docs/design.md`.
- [ ] Run the whole suite as keeper and admin paths; confirm Reset returns to seed.
