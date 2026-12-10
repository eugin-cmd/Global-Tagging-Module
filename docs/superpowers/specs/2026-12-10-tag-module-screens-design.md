# Tag Module: the screens beyond the animal page

Date: 2026-12-10

## Intent

The prototype covers one place in the Tag Module: the Tags tab on an animal's page.
The Figma journey ("Tag User Journey", file `VwdgF4OXUt7JuR2DD44esY`, section
`1994:32828`) has eight flows. Six of them happen on the animal page and are already
built. Two are not built at all: **My Tags Hub** and **Tags Master**. This work adds
them, plus the two screens the existing flows link out to (Tag Entity List, Roles
Notified), so the prototype can be clicked through as a whole module.

## Goals

- Every screen in the two missing flows exists, looks like its Figma frame, and is
  reachable by tapping, not only by a debug switch.
- The new screens share the prototype's data: a tag created in Tags Master appears in
  the hub and in the animal page's add sheet; a deleted category moves its tags.
- State still persists in `localStorage` and **Reset** still clears it.

## Non-goals

- Rebuilding the add flow to match Figma. Decided with the client on 2026-12-10: the
  prototype's one-sheet select-and-commit redesign stays.
- The "You don't have permission to add a Public Tag" sheet (`1994:36023`). The
  redesign removed that dead end on purpose (see `docs/design.md`).
- The animal page's speed-dial FAB, removed by the redesign. (Tags Master keeps its
  own FAB, below.)
- Real entities. Only Shera's page is built; other entities are list rows.
- `private-tags-flow.html` and `tools/build-flow.py` are not touched.

## Anti-goals

- The tap ledger and its comparison against the current build must keep working and
  must not change meaning. It measures adding tags on the animal page.
- No build step, no dependencies, no extra files to serve. `index.html` stays
  self-contained and opens from the file system.

## Approaches considered

1. **Add the missing screens to `index.html`, keep the redesign** (chosen by the
   client). Smallest change, keeps the argument the prototype exists to make.
2. **Rebuild everything to match Figma.** Rejected: discards the redesign and the
   tap comparison.
3. **A second HTML file for the module screens.** Rejected: the screens must share
   state and navigate into the animal page, which two files make awkward.

## What gets built

Figma frame ids are given so each screen is built from `get_design_context` on that
frame, adapted to the prototype's existing CSS variables, chip, card, sheet and
dialog classes.

### 1. My Tags Hub (`1994:33573` public, `1994:33751` private)

A full screen: back arrow, title, search field with filter button, two tabs.

- **Public Tags tab:** a row of single-select entity-type chips (Animal, Species,
  Enclosure, Section, Site), then the public vocabulary for that type grouped under
  category headings with a hairline rule. Empty categories are not shown.
- **Private Tags tab:** one flat set of chips: my private tags, then private tags
  other people made visible. No type chips, no headings.
- Search filters chips by name on the active tab. The filter button opens the
  existing filter panel in a new `hub` context: **Category** on the Public tab,
  **Owner** (Mine / Shared by others) on the Private tab. *(My call.)*
- Tapping a chip opens the Tag Entity List for that tag.
- A floating **+** opens the existing Create New Tag screen for an admin. For a
  keeper it opens the existing private-tag creation path. *(Builder's call how;
  Figma shows the button but not where it leads.)*

### 2. Tag Entity List (`1994:33475` Entities, `1994:33398` Info)

A full screen with a dark teal header: back arrow, tag name, and a two-cell
switcher: **N Entities** and **Info**.

- **Entities:** tabs All / Animals / Species (one tab per entity type the tag has
  entities in), a search field with filter button, and entity cards: thumbnail with
  sex and count badges, AAID, name, species, enclosure, age, weight.
- **Info:** a card with Category, Tag Deadline, Tag Type, Added by, and for a public
  tag with roles a **Roles Notified** link; then a Description card.
- N is the existing placeholder `taggedCount(tag)`, and the list shows exactly N
  generated placeholder rows so the number and the list agree. If Shera carries the
  tag she is the first row.
- Tapping Shera's row opens the animal page. Other rows show a toast saying only
  Shera is built out.
- Figma only draws the animal card. Other types get a plainer card with no
  reference frame: a type icon, the name, and one line of context (Species: latin
  name and animal count; Enclosure: section and site; Section: site; Site: number of
  sections). A tag's N is split across its entity types, animals taking the largest
  share, and there is one tab per type that has rows. *(My call.)*
- The filter button offers **Site** and **Enclosure**, built from the rows shown.
  *(My call.)*
- On Info, **Added by** is who created the tag, so every tag gains a creator and a
  created-on date (seeded for existing tags). **Tag Deadline** is the schedule set
  on Shera when she carries the tag, and the row is left out otherwise, because the
  prototype keeps deadlines per entity. *(My call.)*

### 3. Roles Notified (`1994:34695`)

A bottom sheet: title, close, search, "N Roles Notified", a list of role rows.

- Opened from the Info tab above, and from the existing Tag Details sheet on the
  animal page, for any public tag that has roles.
- Rows are roles, not people: the prototype has no staff data, and the frame's
  count is of roles.
- Avatars are initials on a tinted circle, not the placeholder photo in Figma.
  *(My call: the photo in Figma is a stock placeholder repeated on every row.)*

### 4. Tags Master (`1994:32872` Tags, `1994:33030` Categories)

A full screen titled "Public Tags" with a two-button switcher.

- **Tags:** scrollable category tabs with live counts ("All (23)", "Health (10)"),
  search with filter button, chips. Tapping a chip opens the Tag Entity List. The
  filter button offers **Entity Type** and **Roles Notified**. *(My call.)*
- **Categories:** search field, then one row per category with a chevron. Tapping a
  row opens Category Details.
- A floating **+** expands to two actions: new category, new tag (`1994:33369`).
  Admin only; a keeper can browse Tags Master but sees no **+**, no Edit, no Delete.

### 5. Category sheets

- **Create New Category** (`1994:32859`) and **Edit Category** (`1994:32832`): one
  outlined field, Cancel and Create/Save. Empty and duplicate names are refused
  inline.
- **Category Details** (`1994:33216`, and `1994:33199` for General): name, "Created
  by … • date", Linked Tags and Linked Entities counts, Edit and Delete. General
  has no created-by line and no buttons: it cannot be renamed or deleted.
- **Delete Category?** (`1994:32845`): the existing confirm dialog with Figma's copy.
  Confirming moves the category's tags to General and removes the category.
- Linked Tags is the real count from the vocabulary. Linked Entities is the sum of
  `taggedCount` over those tags.

### 6. Create New Tag, updated (`1994:33245`, `1994:33335`)

The screen exists. Two changes to match Figma:

- **Entity Type** becomes multi-select through the **Select Entity** bottom sheet:
  "N Selected", Select All, five checkbox rows, Done. The field shows the picked
  types joined by commas.
- **Tag Category** gains the **+** in its heading, opening Create New Category and
  selecting the result. The inline "name the new category" input it replaces goes.

Roles stay as the existing chips. *(My call: Figma shows a "Choose Roles" field but
not the picker behind it; the chips already do the job.)*

## Data changes

- The placeholder lists are replaced with the ones Figma now shows:
  - Entity types: Animal, Species, Enclosure, Section, Site.
  - Categories: General, Health, Medical, Behaviour, Nutrition, Welfare,
    Environment, Enrichment, Transfer, Breeding, Compliance. (Figma's "Asdfgh" is
    test junk and is left out.)
  - Roles: Site Manager, Super Admin, Pharmacists, Veterinarians, Nutritionists,
    Dietician, Keeper, Curator.
- Seed tags are remapped onto the new categories (Diet & Feeding → Nutrition,
  Movement & Transfer → Transfer, Administrative → General), a few seed public tags
  get roles so Roles Notified has content, and a handful of public tags are added
  for the non-animal types so the hub's type chips are not empty.
- A tag's `entityType` string becomes an `entityTypes` array. Categories gain
  created-by and created-on.
- The storage key is bumped so old saved state is discarded, as was done for v3.

## Navigation

- A new rail control, **Where you are**: Animal page / My Tags Hub / Tags Master.
  The device opens on the animal page, as today.
- In the device, the animal page's **⋮** button (inert today) opens a small menu
  with My Tags Hub and Tags Master. *(My call: Figma shows neither screen's entry
  point; in the real app they sit in the main menu.)* The animal page's back arrow
  also goes to the hub.
- Every back arrow returns to the screen that opened it.

## The tap ledger

Today every button pressed inside the device counts as a tap. Taps on the hub, the
entity list, Tags Master and their sheets will **not** count, so browsing the module
cannot erode the comparison. Everything on the animal page counts exactly as it does
now, including Roles Notified opened from Tag Details. *(My call.)*
- The rail's "Try it in this order" notes gain steps for the new screens.

## Constraints

- One file, vanilla JS in the existing IIFE, existing naming and comment style.
- Reuse existing pieces before adding new ones: `.sheet`, `.scrim`, `.subtabs`,
  `.tgrow` chips, `.card`, `.fld`, `.cta`, the confirm dialog, the filter panel, the
  toast, `tigerbg` for thumbnails, the `ICO` icon set.
- Work on a new branch `feat/tag-module-screens` off `feat/private-tag-description`.

## Left to the builder

- Exact CSS, class names, and how screens are stacked and animated.
- The shape of the placeholder entity generator.
- Wording of toasts, empty states and inline errors not shown in Figma.

## Done means

Each new screen is opened in a browser at the 390px device width and compared with a
screenshot of its Figma frame; each interaction above is clicked through once as
keeper and once as admin; the existing add, edit, remove, history and filter flows
still work; Reset returns everything to the seed.
