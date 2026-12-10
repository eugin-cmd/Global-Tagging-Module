# Redesigning "add a tag to an entity"

Date: 2026-08-28

## Constraints established with the client

- **Primary user:** a keeper at an enclosure. On a phone, often one-handed, in
  poor light, with seconds to spare.
- **What tags do:** feed filters and search. Nothing is alerted; nobody is paged.
- **Public vs Private:** a distinction about *who owns the word* — Public is the
  organisation's controlled vocabulary that only admins may extend, Private is a
  tag a user makes for themselves. It is not about who can see the animal.
- **Lifecycle:** out of scope. Manual removal works, and ~40 tags on an animal is
  considered acceptable.
- **Deliverable:** a clickable prototype, not production code.

## Problems in the current flow

1. **Two sheets for one action.** The second sheet exists only to host a
   three-option priority toggle — a modal on top of a modal.
2. **One tag per round trip.** Three tags means running the whole loop three times.
3. **Public/Private is forced first.** The user must pick a taxonomy branch before
   picking a tag, though they are thinking "Shera is sick".
4. **The permission error arrives last.** The user learns they cannot add a public
   tag only after typing the name — a dead end at the end of the corridor.
5. **The chip grid has no ranking.** It also contains `Abnormal Behvior` (typo),
   `Abnormal`, and a literal chip named `Tag`.
6. **No affordance matches the frequency of use.** A keeper reuses the same 5–8
   tags for most entries; nothing in the design knows that.

## The design

### Quick-add row, on the animal page

Three chips under the Tags tab, plus `More…`.

- Ranked per-user by frequency weighted by recency, not curated by an admin.
- Falls back to the facility's shared vocabulary for a cold user.
- Excludes tags already on the animal, so the row never offers a no-op.
- **One tap applies the tag.** No confirm. A toast offers Undo for five seconds.

The governing idea: **undo replaces confirmation**. A confirm step charges every
correct action to insure against the rare wrong one. Undo charges only the wrong
one. With tags that merely feed a filter and are trivially removable, confirmation
never earned its cost.

### One sheet, behind `More…`

- Search, a Recent group, then the full vocabulary.
- **Multi-select** — chips toggle, a sticky bar counts, one commit adds them all.
- **One vocabulary.** Public and private tags sit in the same list; private ones
  carry a quiet `yours` badge. No axis is chosen before a tag is chosen.
- **No dead ends.** A search with no match offers
  `Create "<query>" as your private tag`, in place. A keeper who cannot extend the
  shared vocabulary is never told no — they are handed what they *are* allowed to
  do. The permission error screen ceases to exist.

### Priority, moved

Removed from the add path entirely. It is now edited by tapping an applied chip.
Rationale: tags feed filters only, so a mandatory three-option decision on every
add serves a refinement used occasionally. Adds stay instant; the rare tag that
needs ranking still gets it.

If priority turns out to drive something not captured here — a sort order keepers
depend on, a report — it folds back in as an inline segmented control in the
sheet, never as a second screen.

### Also removed

The speed-dial FAB: three unlabelled icons, one of them a home button. The
quick-add row does its only real job.

## Deliberately unchanged

Tag History, manual removal, the `+40` header overflow, and the Public/Private
split *as a filter on the viewing list*.

## The rest of the module (added 2026-12-10)

My Tags Hub, the Tag Entity List, Roles Notified, Tags Master and the category
sheets were added from the Figma journey, section `1994:32828`. The add flow above
was kept as it is. The full reasoning is in
`docs/superpowers/specs/2026-12-10-tag-module-screens-design.md`; the decisions that
depart from Figma are:

- **No permission sheet, no speed-dial on the animal page.** Both were removed by
  this redesign and stay removed. Tags Master keeps a **+** that opens two actions,
  and they are labelled.
- **A private tag is still only a name.** The hub's **+** on Private Tags asks for
  one field, as the add sheet does.
- **Roles are now notified.** The constraint above ("nothing is alerted") predates
  Roles to Notify on Create New Tag. Roles Notified shows who a public tag tells.
- **Taps in the module are not counted**, so the ledger keeps its meaning.
- **Entities other than animals** get a plainer card; Figma draws only the animal one.

## Open questions

- Should the quick-add row be per-user, per-species, or per-enclosure? It is
  per-user here; a species or enclosure signal could sharpen it.
- Should the shared vocabulary be deduplicated before this ships? `Abnormal
  Behvior` / `Abnormal Behaviour` / `Abnormal` are three chips for one idea.
