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
- [ ] Architectural / design changes (if any) are backed by an approved ADR in `docs/adr/` and comply with `docs/design/DESIGN.md`.
- [ ] Only wave-designated UI skills from `docs/design/DESIGN.md §9` were used (zero marketing/landing-page skills such as `hallmark`, `design-taste-frontend`, or `scroll-world`).

## `DESIGN.md` & `better-ui` Craft Verification (Check if UI/CSS changed; otherwise mark N/A)

- [ ] **`100dvh` spatial grid & shrink/RTL safety (`DESIGN.md §2–§4`)**: No `100vw`; group gap ≥ 2× intra-group gap; `min-width: 0` on truncating flex text, `flex-shrink: 0` on icons/avatars/checkboxes, `minmax(0, 1fr)` on text grid tracks; logical properties (`ps/pe/ms/me/inset-inline`) with DOM order matching visual order.
- [ ] **Dual-density & 3-layer OKLCH tokens (`DESIGN.md §3`)**: Consumes semantic/density tokens (`Compact 32px` / `Comfortable 40px`) with zero hardcoded hex colors.
- [ ] **Zero-latency motion & theme freeze (`DESIGN.md §5`)**: High-frequency popups open in `0ms` and exit in `150ms ease-out` from trigger `transform-origin`; buttons press to `scale(0.96)` (`:not(:disabled):active`); drawers/panels use `bounce: 0` with `prefers-reduced-motion` gate; zero `transition-all`; theme toggle suppresses transitions cleanly.
- [ ] **Shortcut input bypass (`DESIGN.md §6`)**: Any single-key shortcuts (`[`, `C`, `F`, `/`, `J`, `K`, `Space`, `S`, `A`, `P`, `M`, `E`, `?`) silently bypass inside inputs and CodeMirror `.cm-editor`.
- [ ] **Concentric radii**: `R_outer = R_inner + padding + border` verified for nested containers with `padding <= 24px`.
- [ ] **Hover isolation**: All `:hover` rules are wrapped inside `@media (hover: hover)`.
- [ ] **Overscroll containment**: Scrollable modals, drawers, popovers, and menus set `overscroll-behavior: contain`.
- [ ] **Surfaces & `forced-colors`**: Depth borders use OKLCH `--shadow-border` (3-layer light / 1-layer dark) paired with `border: 1px solid transparent`.
- [ ] **Image/avatar inset outlines**: Content images and avatars use `1px` inset `oklch` outline (`outline-offset: -1px`).
- [ ] **Icons & `tabular-nums`**: Single icon library, `currentColor`, weight-matched rendered stroke width (`1.5px` / `2px` / `2.5px`), outline-default / fill-active state pair, RTL mirroring for directional icons, `tabular-nums` on `#ref`/points/counts.
- [ ] **Themes & states tested**: Light mode / Dark mode / Reduced motion / Keyboard focus (explicitly list any untested state as `Not verified` below).

## Verification Notes / `Not verified`

<!-- List commands run, screenshots (if UI), and explicitly mark anything not verified. -->
