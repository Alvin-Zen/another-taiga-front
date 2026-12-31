# Upstream `taiga-front` Defect Analysis, Pre-Mortem & Phase 0–2 Roadmap

> **Clean-Room & Evidence Basis:** This architectural dissection examines upstream **Taiga 6** (`kaleidos-ventures/taiga-front` AngularJS 1.5 + CoffeeScript + compiled `theme-taiga.css`, paired with `taiga-back` `/api/v1/` and `taiga-events`) strictly at the public protocol, architectural, and black-box UI level. It copies **zero** upstream source code, templates, SCSS, SVG sprites, or locale files (see [clean-room-policy.md](../governance/clean-room-policy.md)).
>
> All live UI and header measurements cite the authenticated audit in [project-will-will-win-ui-audit.md](../audits/project-will-will-win-ui-audit.md) conducted against `https://project.will-will.win/` (Project `another-taiga-front`, ID `3`). Committed technology choices live in [0001-tech-stack-and-architecture.md](../adr/0001-tech-stack-and-architecture.md).

---

## 1. Macro Architecture & Core Workflow Defects (Benchmarked Against Linear / Plane)

Legacy `taiga-front` suffers from structural bottlenecks inherited from its AngularJS 1.5 + CoffeeScript SPA design and its coupling to `taiga-back` v6's synchronous REST idioms. Each defect below maps the upstream root cause to a concrete, measurable replacement architecture.

### 1.1 Navigation & Context Rupture (Full Route Reload vs. URL-Synced Peek Drawer)

| Dimension | Upstream `taiga-front` (Observed Behavior) | Linear / Plane Benchmark | `another-taiga-front` Target Design |
| --- | --- | --- | --- |
| Primary click action on Kanban/Backlog card | Full AngularJS route transition: `/project/:slug/kanban` → `/project/:slug/us/:ref` | Side peek / modal detail keeps underlying board mounted | URL-synced inline **Peek Drawer**: `/project/:slug/kanban?peek=us-42` |
| Preserved workspace state | Destroyed on route exit: board scroll offset, swimlane collapse state, column scroll, and ephemeral filter UI tear down and must be re-initialized on return | 100% preserved in live DOM / cached viewport state | Underlying board stays mounted in the background; scroll positions, swimlane collapse state, and active filters remain untouched |
| Sequential triage traversal | Click card → wait for detail route → browser Back → wait for board re-render → find next card (3–4 interactions + 2 route fetches per story) | `J`/`K` or `↑`/`↓` moves through visible cards inside drawer; `Esc` closes | Keyboard-first `J`/`K` card traversal inside Peek Drawer, `Esc` dismisses and restores focus to triggering card, `"Promote to Full Page"` button navigates to `/project/:slug/us/:ref` |
| Deep-linkability & sharing | Only full page `/us/:ref` is shareable; board filter + selected card context cannot be shared together | Shareable URL captures both view context and open issue | Zod-validated `?peek=us-<ref>` search param works on cold reload, Back/Forward history, and direct link sharing |

**Measurable Triage Loop Impact (Target Budget vs. Legacy Reload Loop):**
- **Clicks per story reviewed (10-story standup sweep):** Legacy requires ~20 clicks (open + back × 10) vs. **1 click + 9 `J` presses** (10 interactions, zero pointer travel).
- **Return-to-board context recovery latency:** Legacy tears down and reconstructs the Kanban view on Back navigation (`GET /api/v1/userstories...` + full DOM rebuild); Peek Drawer dismissal is a **0 ms network, < 16 ms single-frame** state toggle with exact scroll offset restoration.

---

### 1.2 Network Waterfall & Optimistic Concurrency Control (OCC)

#### A. Serial Project Bootstrap Waterfall
Navigating into a project view in legacy `taiga-front` triggers a chained request sequence before the board becomes interactive:
1. `GET /api/v1/projects/by_slug?slug=<slug>` resolves the numeric `project_id`, statuses, swimlanes, points, roles, and members.
2. Dependent calls fan out only after `project_id` arrives: `GET /api/v1/userstories?project=<id>&status__is_archived=false`, `GET /api/v1/tasks?project=<id>`, `GET /api/v1/userstories/filters_data?project=<id>`, and custom attribute definitions.
3. On the live audited instance, every authenticated route transition also triggers a persistent **HTTP `404`** noise request (`GET /api/v1/user-storage/ffdb3b148eeba93acce74fd55950f0f657ed2c45`, cited in [project-will-will-win-ui-audit.md](../audits/project-will-will-win-ui-audit.md#L180)).

**Target Architecture:**
- Warm a lightweight `projectIdBySlug` cache and persist `slug -> projectId` metadata in TanStack Query (with `staleTime`) so dependent list and `filters_data` queries start **in parallel** on repeat navigations.
- Render immediate skeleton geometry matching final column/card metrics while queries stream in.
- Treat missing `user-storage` keys (`404`) as normal client-initialized defaults instead of retrying or polluting telemetry.

#### B. Synchronous Drag-and-Drop Blocking
Dragging a story across Kanban columns or reordering the Backlog dispatches:
- `POST /api/v1/userstories/bulk_update_kanban_order` (with `project_id` and `bulk_stories` items carrying `us_id`/`story_id`, target `status_id`, `kanban_order`, and `swimlane_id`)
- `POST /api/v1/userstories/bulk_update_backlog_order` (with `project_id` and `bulk_stories` items mapping story IDs to `backlog_order`)

Waiting on the HTTP round-trip before settling the card makes interactions feel sluggish and causes multi-drag thrashing under high latency.

#### C. Critical Protocol Correction: `taiga-back` OCC Returns HTTP `400`, NOT `409`
Many client integrations mistakenly intercept only HTTP `409 Conflict` for Optimistic Concurrency Control (OCC). **Upstream `taiga-back` does NOT return `409`.**

In `taiga-back` (`taiga/projects/occ/mixins.py`, `OCCValidationMixin`), mutable resources carry an integer `version` field validated on `PUT`/`PATCH` requests:
- Missing or invalid `version` parameter → **HTTP `400 Bad Request`** (`"The version parameter is not valid"` / `"The version must be an integer"`).
- Stale `version` (mismatch with database row) → **HTTP `400 Bad Request`** with JSON payload:
  ```json
  {
    "version": ["The version doesn't match with the current one"]
  }
  ```

#### D. Optimistic Mutation + Snapshot Rollback + 3-Way Field-Level Merge
`another-taiga-front` replaces naive "alert user and reload page" failure handling with a deterministic OCC interceptor (see also [ADR-0001 §2](../adr/0001-tech-stack-and-architecture.md)):

```mermaid
flowchart TD
    A["User edits field / drags card (optimistic patch)"] --> B["Capture base snapshot (version V0) & update UI immediately"]
    B --> C["Send PATCH / POST with version: V0 + X-Session-Id"]
    C --> D{"HTTP response"}
    D -->|"200 OK"| E["Commit returned version V1 as new high-water mark"]
    D -->|"400 with body.version (or defensive 409/412)"| F["GET latest server resource (version V2)"]
    F --> G{"3-Way Diff: (base, localPatch, latestServer)"}
    G -->|"Disjoint fields modified"| H["Auto-rebase localPatch onto V2 & retry PATCH once"]
    G -->|"Same field conflict"| I["Rollback disputed field & open interactive conflict diff prompt"]
    D -->|"Other 4xx / 5xx / network error"| J["Rollback to base snapshot & show actionable toast"]
```

- **Disjoint-field auto-rebase:** Example — User A changes `subject` while User B changed `assigned_to`. The interceptor merges cleanly onto `V2` and retries once without interrupting User A.
- **Same-field conflict prompt:** Example — Both User A and User B edited `description` or `status`. The UI rolls back cleanly to avoid silent data loss and surfaces side-by-side local vs. server values with *Keep Mine*, *Accept Server*, and *Copy Draft* actions.

---

### 1.3 High-Density 2D Board (`Swimlane × Status`) & Backlog Scaling

**Upstream Root Causes:**
- **AngularJS `$digest` watcher explosion:** On boards with **200+ User Stories/Tasks × multiple Swimlanes**, each card mounts nested directives (`tg-svg`, avatars, tags, points, blocked indicator, task counts, inline watchers). Every mouseover, filter keystroke, or WebSocket tick triggers dirty-checking across thousands of watchers inside a single `$digest` cycle, causing dropped frames (> 50–100 ms input latency).
- **DOM & Order Thrashing:** Rendering every card eagerly across all `Swimlane × Status` cells creates heavy DOM trees even when 70%+ of cards sit outside the viewport. Unthrottled drags fire overlapping `bulk_update_kanban_order` / `bulk_update_backlog_order` requests that can arrive out of order and scramble `kanban_order` / `backlog_order`.
- **Unclassified Swimlane Bucket (`swimlane: null`):** Live API headers confirm `taiga-info-userstories-without-swimlane: "true"` ([project-will-will-win-ui-audit.md](../audits/project-will-will-win-ui-audit.md#L96)). Stories without an assigned swimlane must be deterministically bucketed into an explicit unclassified lane without corrupting cross-lane bulk ordering.

**Target Design:**
1. **Headless Virtualization:** Render only visible card rows/columns via `@tanstack/react-virtual` (overscan tuned for fast wheel scrolling), keeping live DOM node counts bounded even at 500+ stories.
2. **Zero-Reconciliation Native DnD:** Use `@atlaskit/pragmatic-drag-and-drop` built on native HTML5 drag events rather than full-list React/Angular re-renders during pointer movement; update drop indicators purely via lightweight edge attributes.
3. **Debounced, Coalesced Bulk-Order Persistence:** Batch rapid consecutive card moves (e.g., sorting 4 cards in 2 seconds) into a single queued `POST /api/v1/userstories/bulk_update_kanban_order` or `bulk_update_backlog_order` payload per board/lane mutation epoch, keyed by `clientEpoch` so stale responses cannot overwrite newer local positions.

---

### 1.4 Keyboard Flow & Shareable URL Filters

| Capability | Upstream `taiga-front` | `another-taiga-front` Target |
| --- | --- | --- |
| Command Palette | None (must hunt through sidebar/top nav/project menus) | Global `Cmd/Ctrl+K` palette (`cmdk`) for jump-to-story, switch view/project, toggle theme, and quick actions |
| Single-Key Shortcuts | Minimal/inconsistent; focus traps absent | `C` create story, `F` focus filter, `J`/`K` traverse cards, `Enter` open peek drawer, `Esc` close & restore focus (disabled while typing inside inputs/CodeMirror) |
| Focus Ring & Trap | **Live audit:** `0` `:focus-visible` rules; global `:focus` is `outline: 1px dotted #008aa8` overridden by `outline: 0` on inputs and `border: 0` on buttons; `.lightbox` lacks a dedicated focus-trap container ([audit §5](../audits/project-will-will-win-ui-audit.md#L178-L179)) | Roving tabindex across cards/columns, high-contrast `:focus-visible` ring, strict Radix focus trapping & trigger-focus restoration on Peek Drawer / Dialog / Popover |
| Filter Persistence & Sharing | Sidebar filter state is mostly ephemeral in memory; copying the browser URL loses active status/assignee/epic/tag filters | Deterministic Zod-typed URL search params mapped bidirectionally to `/api/v1/userstories/filters_data` keys (`status`, `assigned_to`, `tags`, `epic`, `milestone`, `swimlane`, `q`, `peek`) |

---

## 2. Micro Visual System & Frontend Engineering Defects

Empirical measurements below come directly from the live authenticated audit of `https://project.will-will.win/` (`v-1778767629306/styles/theme-taiga.css`, `471,122` bytes, `4,807` total rules, `4,631` non-RTL) documented in [project-will-will-win-ui-audit.md](../audits/project-will-will-win-ui-audit.md).

### 2.1 Global SCSS Specificity & Hardcoded Hex Palettes (Blocking Perceptual Dark Mode)
- **Measured Defect:** Upstream compiles a monolithic `471 KB` global stylesheet (`theme-taiga.css`) with hardcoded hex fills and borders (`#008aa8`, `#5a5b72`, `#70728f`, `#e44057`, `#d8dee9`, `#eceff4`, `#2e3440`, `#5cbaa9`).
- **Live Theme Reality:** `/conf.json` returns `themes: ["taiga"]` and `defaultTheme: "taiga"`. In User Settings (`/user-settings/user-profile`), `<select name="theme">` exposes only `["-- 使用默认主题--", "taiga"]`. **Native Dark Mode does not exist on the live instance** (explicitly marked `Not verified` in [audit §2 & §6](../audits/project-will-will-win-ui-audit.md#L85)).
- **Target Fix:** Replace monolithic SCSS specificity overrides with Tailwind CSS v4 + semantic **OKLCH dual-theme CSS variables** (perceptually uniform lightness across light and dark surfaces, instant theme toggle without reloading or rebuilding).

### 2.2 Numeric Alignment, Border Noise & `better-ui` Audit Cross-Reference

| Defect Category | Empirical Finding from Live Audit (`project-will-will-win-ui-audit.md`) | Severity | `another-taiga-front` Design Requirement |
| --- | --- | --- | --- |
| Touch Hover Latching | **`0 / 531`** `:hover` rules wrapped in `@media (hover: hover)` or `@media (any-hover: ...)` (e.g., `.btn-big:hover`, `.dropdown-menu li:hover`, `.sprints .sprint-table .row:hover`, `.lightbox .close:hover`) | **`HIGH` (`Block`)** | Tailwind CSS v4 compiles `hover:` variants inside `@media (hover: hover)` by default; zero raw `:hover` CSS |
| Scroll Chaining & Tap Flash | **`0`** `overscroll-behavior` rules across `tg-filter`, `.filter-list`, `.taskboard-column`, `.kanban-table-swimlane`, `.history-wrapper`, `.notifications-list`; **`0`** `-webkit-tap-highlight-color` rules | `MEDIUM` | `overscroll-behavior: contain` on all scrollable drawers/dialogs/menus/columns; `-webkit-tap-highlight-color: transparent` on custom buttons |
| Heavy Border Noise & Elevation | **`71`** `box-shadow` declarations mixing opaque `1px solid #d8dee9` / `#eceff4` borders with offset `rgba(...)` shadows (`.card`, `.pop-status`, `.watch-options`, `.popover`); **`0`** `@media (forced-colors: active)` rules; `.kanban-task-selected.card` omits `border: 1px solid transparent` under its `1px` `#5cbaa9` shadow ring | `MEDIUM` | Exact OKLCH layered `--shadow-border` (3-layer light / 1-layer dark) paired with `border: 1px solid transparent` on every elevated card/popover/ring |
| Non-Concentric Radii | **`201`** `border-radius` rules; `.taskboard-column` (`4px` radius, `16px` padding) wraps `.card` (`4px` radius) → **delta `-16px`** (expected `R_outer = 20px`); `.pop-status`/`.watch-options` (`4px`, `8px` pad) wrap `0px`-radius rows | `MEDIUM` | `calc()` concentric radius tokens enforcing `R_outer = R_inner + padding + borderWidth` for `padding <= 24px` |
| Missing `tabular-nums` | **`0`** rules declaring `tabular-nums` or `font-variant-numeric` | Out-of-scope (`better-typography`, higher priority) | Apply `font-variant-numeric: tabular-nums` to all `#ref` IDs, story points, WIP limits, counts, and velocity/sprint tables |
| Icon Pipeline & Hardcoded Fills | Hybrid dual pipeline: AngularJS `<tg-svg>` (`152`-symbol sprite) + Angular shell inline `<svg>` (`24×24`, `16×24`); hardcoded hex fills (`#008aa8`, `#5a5b72`, `#d8dee9`, `#e44057`); fractional render sizes (`20.79px`, `14.39px`, `13px`) | `MEDIUM` | Single library (`lucide-react`) + shared `<Icon />` wrapper enforcing `currentColor`, integer grid sizes (`16`/`20`/`24`), and `absoluteStrokeWidth` matched to adjacent text weight (`400 → 1.5px`, `500–600 → 2px`, `700 → 2.5px`) |
| Optical Padding & Image Outlines | Symmetric padding on icon+text buttons (`.btn-small`, `.btn-big`, `.btn-filter`); **`0`** `<img>` inset `oklch` outlines (`10` `<img>` on `/kanban`, `3` on `/us/4`; `.avatar img` uses hard `2px solid #fff`) | `LOW` | `2px` less inline padding on icon side of icon+text buttons; `outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px` (dark: `oklch(1 0 0 / 0.1)`) on avatars/content photos |
| RTL & i18n Drift | **`216`** `.rtl` class-scoped rules instead of `[dir="rtl"]`; mixed English `"Add new bulk"` alongside Chinese `"新建"` / `"隐藏栏位"` on `/kanban`; `.card-epic` truncates at ~20 chars | `LOW` / Layout | `[dir="rtl"]` logical properties + directional-only icon mirroring (`ar`/`fa`/`he` from `/conf.json`); complete i18n key coverage & flexible epic badges |

> **Audit Verdict Cross-Reference:** Because `0 / 531` `:hover` rules are guarded by `@media (hover: hover)`, [project-will-will-win-ui-audit.md](../audits/project-will-will-win-ui-audit.md#L204-L208) records a **`Block`** verdict against upstream `theme-taiga.css`. All findings above are day-one architectural constraints baked into [ADR-0001 §5](../adr/0001-tech-stack-and-architecture.md).

---

## 3. Pre-Mortem: Assume `another-taiga-front` Stalls or Dies After 3 Months

Imagine it is 90 days from kickoff: contributors have stopped opening PRs, self-hosters rolled back to legacy `taiga-front-dist`, and the repo is stalled. Below are the **3 deadliest traps** most likely to cause that failure — and the mandatory upfront mitigations built into our Phase 0 / Phase 1 plan.

### Trap 1: The Full-Surface Parity Trap (Death by Scope Creep)
- **Failure Scenario:** Contributors try to clone every legacy Taiga module (Admin permission matrices, custom fields editor, Webhooks, GitHub/GitLab/Jira/Trello importers, Wiki Markdown history, Issues, Epics Gantt, Jitsi videoconference rooms) before shipping a usable daily driver. At month 3, 25 routes are 60% finished, none are reliable enough for real standups, and maintainer burnout kills the project.
- **Upfront Mitigation:**
  - Lock **Phase 1 MVP** to a razor-sharp daily-driver vertical slice: Auth + Project Switcher + **2D Kanban** + **Backlog/Sprints** + **URL-synced Peek Drawer** + **Minimal Full Story Page**.
  - Ship an explicit **`"Open in Legacy Taiga"` deep-link escape hatch** in the header/command palette and for every deferred route (`/admin/*`, `/wiki/*`, `/issues/*`, importers, videoconference), configured cleanly via runtime fallback URL. Users can adopt `another-taiga-front` for 90% of daily sprint work on day one with zero risk of getting stranded.

### Trap 2: Undocumented `taiga-back` Protocol Landmines (Death by Production Bugs)
- **Failure Scenario:** Early mocks assume ideal REST semantics (`409 Conflict`, full JSON arrays, complete CORS headers, non-null swimlanes). When real self-hosters drop the container in front of a production Taiga 6 instance:
  1. Concurrent edits fail silently or crash because **`taiga-back` `OCCValidationMixin` returns HTTP `400 Bad Request` (`body.version`)**, not `409 Conflict`.
  2. Sending `x-disable-pagination: "true"` against a 10,000-story legacy project blows up browser memory and triggers multi-second main-thread JSON parse freezes.
  3. Cross-origin deployments lose metadata headers because **`access-control-expose-headers` was observed truncated at 256 characters** on live `https://project.will-will.win/` (`...taiga-info-usersto`, [audit §2 & §5](../audits/project-will-will-win-ui-audit.md#L97)), chopping off `taiga-info-userstories-without-swimlane`!
  4. Stories with `swimlane: null` disappear or scramble column orders during `bulk_update_kanban_order`.
- **Upfront Mitigation:**
  - Build a **Phase 0 Dockerized `taiga-back` v6 contract test suite** exercising real `/conf.json`, `/api/v1/auth/refresh`, `x-paginated*` headers, HTTP `400` `OCCValidationMixin` conflict payloads, `swimlane: null` buckets, and `bulk_update_*_order` endpoints.
  - Enforce **bounded pagination guards** (`maxUnpaginatedThreshold` fallback to paged fetching whenever `x-pagination-count` exceeds the safe ceiling, never blindly fetching unbounded lists).
  - Recommend and default to **same-origin Nginx reverse-proxy deployment** so JavaScript is never blinded by truncated cross-origin `access-control-expose-headers`.

### Trap 3: Optimistic DnD vs. `taiga-events` Self-Echo Rubber-Banding (Death by Trust Erosion)
- **Failure Scenario:** A user drags a card from *New* to *In progress*. Optimistic UI moves it instantly. 150 ms later, `taiga-events` broadcasts the WebSocket change frame from RabbitMQ back to the board. Because the event arrives out-of-order relative to a second rapid drag or carries stale ordering metadata before the HTTP response finishes, the card **snaps back** to *New*, then jumps forward again. Two rounds of rubber-banding destroy user trust faster than any visual defect.
- **Upfront Mitigation:**
  - Generate a tab-unique `sessionId = crypto.randomUUID()` on boot; attach it to both the WebSocket `auth` handshake and outgoing REST `X-Session-Id` header.
  - **Self-Echo Suppression:** Drop any incoming `taiga-events` frame where `frame.session_id === localSessionId`.
  - **`version` High-Water Mark:** Ignore any WebSocket event or delayed HTTP response whose entity `version` is lower than the locally committed high-water mark.
  - **Mutation-in-Flight Deferral:** While a drag or coalesced bulk-order mutation is pending for a board, queue remote invalidations and reconcile cleanly only once the in-flight queue settles.

---

## 4. Phase 0 / Phase 1 / Phase 2+ Scope Matrix

Every item maps directly to the live Taiga 6 roadmap created on `https://project.will-will.win/project/another-taiga-front` (Milestones `7`, `8`, `9`; Epics `#1`–`#3`; User Stories `#4`–`#11`).

| Phase | Milestone / Epic / Stories | Status / Priority | In-Scope Deliverables | Explicit Non-Goals / Deferred |
| --- | --- | --- | --- | --- |
| **Phase 0: Contracts & Design Foundation** | Milestone `7` (`2027-01-01` ~ `2027-01-21`), Epic `#1`, US `#4`, `#5`, `#6` | **Must-Have Foundation** | Dual-mode `/conf.json` loader (bind-mount + `TAIGA_*` `envsubst` + Nginx `=404` guard + Zod validation); `ky` + `zod` `/api/v1/` transport (`x-paginated*`, bounded `x-disable-pagination`, single-flight `401` refresh mutex, HTTP `400` `version` 3-way OCC interceptor); Dockerized `taiga-back` contract test suite; OKLCH dual-theme tokens & `better-ui` primitives (`@media (hover: hover)`, `--shadow-border`, `overscroll-behavior: contain`, concentric radii, `tabular-nums`, `<Icon />`) | Production UI screens, custom theme marketplace, admin settings UI |
| **Phase 1: Core Vertical Slice MVP** | Milestone `8` (`2027-01-22` ~ `2027-02-28`), Epic `#2`, US `#7`, `#8`, `#9` | **Must-Have MVP (Release Gate)** | Login (`/api/v1/auth`, normal/LDAP/OAuth flags from `/conf.json`) & Project Switcher; Virtualized **2D `Swimlane × Status` Kanban** with native DnD + coalesced `bulk_update_kanban_order` + `swimlane: null` handling; Virtualized **Backlog & Sprints** with `bulk_update_backlog_order`; **URL-synced Peek Drawer** (`?peek=us-<ref>`, `Esc`, `J`/`K`, promote-to-page); **Lossless Markdown Editor** (CodeMirror 6 + attachment paste); **Deterministic URL Filters** mapped to `filters_data`; `"Open in Legacy Taiga"` deep-link escape hatch | Epics Gantt/Timeline, Issues module, Wiki pages, Videoconference (Jitsi), Admin matrices, Webhooks, Importers |
| **Phase 2: Realtime & Power-User Workflows** | Milestone `9` (`2027-03-01` ~ `2027-03-31`), Epic `#3`, US `#10`, `#11` | **Post-MVP Expansion** | `TaigaEventsClient` WebSocket state machine (`ping`/`pong` heartbeat driven by `conf.json`, jittered reconnect, ref-counted `routing_key` subscriptions, `sessionId` echo suppression, `version` HWM, drag-in-flight deferral); Global **`Cmd/Ctrl+K` Command Palette** & full single-key shortcut sheet; Read/Edit Epics overview; Complete RTL (`[dir="rtl"]` for `ar`/`fa`/`he`) runtime QA | Multi-user CRDT co-editing beyond OCC, offline-first write queue, custom plugin SDK |
| **Phase 3+: Cut / Deferred Modules** | *(Unscheduled; bridged via legacy deep-link)* | **Explicitly Cut for Now** | Issues tracker, Wiki full editor/history, Jitsi videoconference rooms, Admin project/role/membership/status/webhook matrices, Third-party importers (GitHub/GitLab/Jira/Trello), `contribPlugins` legacy AngularJS extensions | Revisit only after Phase 1 & Phase 2 achieve sustained daily-driver adoption |
