# LagZap desktop

## lagzap core first

- When the desktop app uses changes in lagzap (the core repo, `../..`), first
  ask to commit lagzap and tag a new version. After the person confirms, do
  both, then point the desktop app at that version (`go get
  github.com/lagzap/lagzap@<tag>`) before continuing here.
- "Tag" means tag lagzap, not this repo. The next tag is `v0.1.10-beta.N`, one
  past the highest on the remote (`git ls-remote --tags origin`). Push the tag,
  point this app at it, then commit and push this repo to `dev` with no tag of
  its own. Tag the desktop repo only when the person asks for a desktop
  release.

## Changelog

- Write `CHANGELOG.md` only when asked to commit, not while working. Then add
  every user-facing change in that commit (added, changed, fixed, removed)
  under `## [Unreleased]`, in the Keep a Changelog sections already used there.
  Write it for users, in plain words; no internal names.
- Before committing, show the changelog entries and ask the person committing
  to review them. Commit only after they confirm.

## Frontend design

- The frontend is based on Material Design 3 (Vuetify `md3` blueprint). Every new
  or changed component, dialog or popup follows Material for motion, sizing,
  spacing, shape and transitions.
- Moving between steps, pages or panes animates (shared axis, forward and back;
  `v-window` does it), never an instant swap. Honour `prefers-reduced-motion`.
- Motion: 200 to 300 ms with emphasized easing `cubic-bezier(0.2, 0, 0, 1)`.
  Height changes animate too.
- Sizing: 4dp grid. Dialogs: 24 padding, headline-small title, 16 gap to the
  content, 24 above the actions, 8 between action buttons, 280 to 560 wide.
  Buttons 40 high, text fields 56 (default density), touch targets 48.
- Get Material sizing and motion from the Vuetify md3 components and their
  defaults. Don't write custom CSS to re-size or re-space them.
- Use the Vuetify 3 API: `title`, `subtitle` and `prepend-icon` props on
  `v-card` and `v-list-item`, or the `#title` and `#subtitle` slots for custom
  content. Never nest `v-card-title`, `v-card-subtitle` or `v-card-item` for them.
- Corners are concentric, as in Apple's design: a shape inside a card has the
  card's radius minus the gap to the card's edge (24 radius and 16 padding gives
  8). Avatars and icon tiles are rounded squares by that rule, never circles.
