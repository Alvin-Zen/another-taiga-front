## Summary

<!-- Briefly describe what this PR changes and why. -->

- **Related issue / ADR**: #
- **Phase / Scope**: <!-- e.g. Phase 0 Governance / Phase 1 MVP / Docs -->

## Type of Change

- [ ] Governance / Documentation (`docs/`, `README.md`, `CONTRIBUTING.md`)
- [ ] Architecture Decision Record (`docs/adr/`)
- [ ] Feature (Phase 1 MVP vertical slice)
- [ ] Bug fix / Performance improvement
- [ ] Refactor / Chore

## Clean-Room Compliance Attestation (Required)

- [ ] This PR relies **only** on allowed public interoperability interfaces (`/conf.json`, `/api/v1/*`, `x-paginated*` / `x-disable-pagination` headers, `taiga-events` WebSocket JSON frames, and black-box UI observation).
- [ ] Zero code, templates, SCSS/`theme-taiga.css`, SVG sprites, fonts, illustrations, or `locale-*.json` strings were copied, ported, or translated from upstream `kaleidos-ventures/taiga-front`.
- [ ] Any new dependency (if added) uses a permissive license compatible with MIT (no GPL/AGPL taint).
- [ ] Architectural changes (if any) are backed by an approved ADR in `docs/adr/`.

## `better-ui` Craft Verification (Check if UI/CSS changed; otherwise mark N/A)

- [ ] **Concentric radii**: `R_outer = R_inner + padding + border` verified for nested containers with `padding <= 24px`.
- [ ] **Hover isolation**: All `:hover` rules are wrapped inside `@media (hover: hover)`.
- [ ] **Overscroll containment**: Scrollable modals, drawers, popovers, and menus set `overscroll-behavior: contain`.
- [ ] **Surfaces & `forced-colors`**: Depth borders use OKLCH `--shadow-border` (3-layer light / 1-layer dark) paired with `border: 1px solid transparent`.
- [ ] **Image/avatar inset outlines**: Content images and avatars use `1px` inset `oklch` outline (`outline-offset: -1px`).
- [ ] **Icons**: Single icon library, `currentColor`, weight-matched rendered stroke width (`1.5px` / `2px` / `2.5px`), outline-default / fill-active state pair, RTL mirroring for directional icons.
- [ ] **Themes & states tested**: Light mode / Dark mode / Reduced motion / Keyboard focus (explicitly list any untested state as `Not verified` below).

## Verification Notes / `Not verified`

<!-- List commands run, screenshots (if UI), and explicitly mark anything not verified. -->
