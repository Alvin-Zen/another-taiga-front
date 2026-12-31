# Live UI Polish Audit: `https://project.will-will.win/` (Self-Hosted Taiga 6)

> **Scope & Audit Standard:** Logged-in black-box DOM/CSSOM audit conducted against the `better-ui` exact-value specification (`SKILL.md`, `surfaces.md`, `icons.md`, `reporting.md`). This document captures empirical baseline measurements from the live self-hosted Taiga 6 instance so `another-taiga-front` can engineer against verified protocol and visual-system facts without copying upstream `taiga-front` source code or assets (see [clean-room-policy.md](../governance/clean-room-policy.md)).

- **Target Origin:** `https://project.will-will.win/` (confirmed self-hosted **Taiga 6**, UI locale `zh-hans`)
- **Primary Stylesheet Inspected:** `v-1778767629306/styles/theme-taiga.css` (`471,122` bytes; `4,807` total CSS rules, `4,631` non-RTL) + `4` `<head> <style>` blocks
- **Audited Authenticated Surfaces (4):**
  1. `/project/another-taiga-front/kanban` (Kanban Board)
  2. `/project/another-taiga-front/backlog` (Backlog & Sprints)
  3. `/project/another-taiga-front/us/4` (User Story Detail) & `/project/another-taiga-front/epics` (Epics)
  4. Overlays: Kanban Filter side panel (`tg-filter`) & Create User Story modal (`tg-lightbox`)
- **Methodology & Sandbox Constraint:** Browser sandbox disables `page.evaluate()` and direct `localStorage` reads. API response headers and `/conf.json` were captured from live authenticated XHR/fetch responses; CSSOM rules were parsed verbatim from the live `theme-taiga.css` stylesheet and `<head> <style>` blocks alongside live DOM/bounding-box inspection across the 4 surfaces above. Any check requiring unavailable theme states or direct JS runtime evaluation is explicitly marked `Not verified`.
- **Host Evidence Screenshot:** `taiga-final-step-151.png` (captured from live authenticated session on `https://project.will-will.win`, `blocked_origins: none`).

---

## 1. Live Instance Context: Taiga Project & Roadmap Baseline

| Field | Observed Value |
| --- | --- |
| Project Name | `another-taiga-front` |
| Project ID | `3` |
| Project Slug | `another-taiga-front` |
| Template | Scrum (`冲刺`) |
| Visibility | Private (`私有项目`) |
| Base URL | `https://project.will-will.win/project/another-taiga-front` (`/kanban`, `/backlog`, `/epics`) |
| Enabled Modules (`PATCH /api/v1/projects/3` → HTTP `200`) | `Epics (史诗)`, `Backlog (冲刺)`, `Kanban (看板)` |
| Disabled Modules | `Issues (问题)`, `Wiki`, `Videoconference (视频会议)` |

### Created Milestones (Sprints)

| ID | Name | Date Range | Slug |
| --- | --- | --- | --- |
| `7` | `Phase 0: 架构契约与设计基座` | `2027-01-01` ~ `2027-01-21` | `phase-0-jia-gou-qi-yue-yu-she-ji-ji-zuo` |
| `8` | `Phase 1: 核心看板/Backlog/抽屉 MVP` | `2027-01-22` ~ `2027-02-28` | `phase-1-he-xin-kan-ban-backlogchou-ti-mvp` |
| `9` | `Phase 2: 实时协同与高阶扩展` | `2027-03-01` ~ `2027-03-31` | `phase-2-shi-shi-xie-tong-yu-gao-jie-kuo-zhan` |

### Created Epics

| Ref | ID | Title | Route |
| --- | --- | --- | --- |
| `#1` | `17` | `[Phase 0] 运行时契约 (/conf.json)、API 传输层与 OKLCH/better-ui 设计基座` | `/project/another-taiga-front/epic/1` |
| `#2` | *(not captured in JSON; `#2` in UI)* | `[Phase 1] 二维 Kanban、Backlog 与 URL 同步 Peek Drawer MVP 垂直切片` | `/project/another-taiga-front/epic/2` |
| `#3` | `19` | `[Phase 2] taiga-events 实时状态机、Cmd+K 命令流与渐进模块扩展` | `/project/another-taiga-front/epic/3` |

### Created User Stories (8/8 linked; 3 moved on Kanban & verified across reload)

| Ref | ID | Title | Sprint (ID) | Epic | Status | Route |
| --- | --- | --- | --- | --- | --- | --- |
| `#4` | `478` | `/conf.json 零重编译 Nginx 容器运行时加载器（与 Zod 校验）` | Phase 0 (`7`) | `#1` | `进行中` | `/us/4` |
| `#5` | *(UI ref)* | `/api/v1/ 自定义分页头与 HTTP 400 version OCC 传输层` | Phase 0 (`7`) | `#1` | `进行中` | `/us/5` |
| `#6` | *(UI ref)* | `OKLCH 双主题 Token 与 better-ui 基础原语基座` | Phase 0 (`7`) | `#1` | `准备好` | `/us/6` |
| `#7` | *(UI ref)* | `二维 Swimlane × Status Kanban 虚拟化看板与乐观拖拽` | Phase 1 (`8`) | `#2` | `新建` | `/us/7` |
| `#8` | *(UI ref)* | `Backlog 列表虚拟化与 bulk_update_backlog_order 批量排序` | Phase 1 (`8`) | `#2` | `新建` | `/us/8` |
| `#9` | *(UI ref)* | `URL 同步内联 Peek Drawer（?peek=us-）与结构化过滤器` | Phase 1 (`8`) | `#2` | `新建` | `/us/9` |
| `#10` | *(UI ref)* | `taiga-events WebSocket 状态机与 sessionId 自回显抑制` | Phase 2 (`9`) | `#3` | `新建` | `/us/10` |
| `#11` | *(UI ref)* | `Cmd/Ctrl+K 全局命令面板与键盘流转快捷键` | Phase 2 (`9`) | `#3` | `新建` | `/us/11` |

---

## 2. Live Runtime Contract Facts (`/conf.json` & `/api/v1/`)

### `/conf.json` (HTTP `200`)

| Key | Observed Value |
| --- | --- |
| `api` | `"https://project.will-will.win/api/v1/"` |
| `eventsUrl` | `"wss://project.will-will.win/events"` |
| `baseHref` | `"/"` |
| `eventsMaxMissedHeartbeats` | `5` |
| `eventsHeartbeatIntervalTime` | `60000` |
| `eventsReconnectTryInterval` | `10000` |
| `debug` / `debugInfo` | `false` / `false` |
| `defaultLanguage` | `"en"` *(server returns `content-language: "zh-hans"` for authenticated user)* |
| `themes` / `defaultTheme` | `["taiga"]` / `"taiga"` |
| `defaultLoginEnabled` / `publicRegisterEnabled` | `true` / `false` |
| `feedbackEnabled` / `supportUrl` | `true` / `"https://community.taiga.io/"` |
| `privacyPolicyUrl` / `termsOfServiceUrl` / `maxUploadFileSize` | `null` / `null` / `null` |
| `contribPlugins` | `[]` |
| `gitHubClientId` / `gitLabClientId` / `gitLabUrl` | `""` / `""` / `""` |
| `tagManager` / `tribeHost` | `{"accountId":null}` / `null` |
| Importers / Gravatar flags | all `false` |
| `rtlLanguages` | `["ar", "fa", "he"]` |

> **Theme Availability Note:** `/conf.json` only exposes `themes: ["taiga"]`, and `/user-settings/user-profile` `<select name="theme">` only lists `["-- 使用默认主题--", "taiga"]`. **Dark mode does not exist on this live instance**, so all dark-mode checks are explicitly marked `Not verified` below.

### Live `/api/v1/userstories` Response Headers

1. **`GET /api/v1/userstories?milestone=null&page=1&project=3` → HTTP `200`**
   - `content-length`: `2` (0 unassigned items)
   - `x-paginated`: `"true"`
   - `x-paginated-by`: `"30"`
   - `x-pagination-count`: `"0"`
   - `x-pagination-current`: `"1"`
   - `taiga-info-backlog-total-userstories`: `"0"`
   - `taiga-info-userstories-without-swimlane`: `"true"`
   - `access-control-expose-headers`: `"x-pagination-count,x-paginated,x-paginated-by,x-pagination-current,x-pagination-next,x-pagination-prev,x-site-host,x-site-register,taiga-info-total-opened-milestones,taiga-info-total-closed-milestones,taiga-info-backlog-total-userstories,taiga-info-usersto"` *(observed truncated at 256 chars — critical interoperability finding for cross-origin deployments!)*
   - `access-control-allow-headers`: `"content-type,x-requested-with,authorization,accept-encoding,x-disable-pagination,x-lazy-pagination,x-host,x-session-id,set-orders"`
   - `content-language`: `"zh-hans"`
   - `vary`: `"Accept-Language"`
2. **`GET /api/v1/userstories?project=3&status__is_archived=false` → HTTP `200`**
   - 8 cards rendered; `taiga-info-userstories-without-swimlane: "true"`; `content-encoding: "zstd"`; **no `x-paginated` header** when `x-disable-pagination` is sent.

---

## 3. Executive Summary Metrics (`theme-taiga.css` + Live DOM)

| Metric | Measured Value | `better-ui` Target | Status |
| --- | --- | --- | --- |
| `:hover` rules wrapped in `@media (hover: hover)` / `(any-hover: ...)` | `0 / 531` | `100%` | **FAIL (`HIGH`)** |
| `overscroll-behavior` / `overscroll-behavior-y` rules | `0` | `contain` on all scrollable overlays | **FAIL (`MEDIUM`)** |
| `-webkit-tap-highlight-color` rules | `0` | `transparent` on custom-pressed controls | **FAIL (`MEDIUM`)** |
| `@media (forced-colors: active)` rules | `0` | `border: 1px solid transparent` under shadow rings | **FAIL (`MEDIUM`)** |
| `border-radius` declarations scanned | `201` | Concentric `R_outer = R_inner + padding + border` | **FAIL (`MEDIUM`)** |
| `box-shadow` declarations scanned | `71` | 3-layer `oklch` light / 1-layer `oklch` dark | **FAIL (`MEDIUM`)** |
| `<img>` elements with `1px` `-1px` inset `oklch` outline | `0` (`10` on `/kanban`, `3` on `/us/4`) | `outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px` | **FAIL (`LOW`)** |
| `border-radius` concentricity gap on Kanban column → card | `4px` outer vs `4px` inner (`padding: 16px`, diff `-16px`) | `R_outer = 20px` (or treat surfaces separately if unpadded) | **FAIL (`MEDIUM`)** |
| Icon system consistency | Hybrid: `tg-svg` (`152` `<symbol>` sprite) + Angular inline `<svg>` | One icon library per surface | **FAIL (`MEDIUM`)** |
| Dark-mode theme checks | Unavailable (`themes: ["taiga"]`) | Verify both themes | `Not verified` |

---

## 4. `better-ui` Findings (Grouped by Violated Principle, Ordered `HIGH` → `MEDIUM` → `LOW`)

### Principle 1: Hover Effects Only on Hover-Capable Pointers

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `HIGH` | `theme-taiga.css` (global across `/kanban`, `/backlog`, `/us/4`, `/epics`, overlays) — `531` `:hover` rules including: `.btn-big:hover, .btn-board:hover, .btn-filter:hover, .btn-icon:hover, .btn-small:hover`, `.btn-filter.active, .btn-filter:hover`, `.btn-board:hover`, `.btn-board[variant=blocked]:hover`, `.btn-link[variant=icon]:hover`, `.btn-link[variant=icon]:hover>tg-svg`, `.btn-form:hover`, `.dropdown-menu .active, .dropdown-menu li:hover`, `.sprints .sprint-table .row:hover`, `.lightbox .close:hover` | `0 / 531` `:hover` rules wrapped in `@media (hover: hover)` or `@media (any-hover: ...)`; e.g., `.btn-big:hover, .btn-board:hover, .btn-filter:hover, .btn-icon:hover, .btn-small:hover { background-color: #008aa8; color: #fff }`, `.dropdown-menu li:hover { background-color: #6eb7db; color: #fff }`, `.sprints .sprint-table .row:hover { background: rgba(112,114,143,.2); cursor: move; transition: background .2s ease-in }`, `.lightbox .close:hover { fill: #ffa0a0 }` | Wrap all hover-only selectors in `@media (hover: hover) { ... }` (in `another-taiga-front`, Tailwind CSS v4 `hover:` variants compile under `@media (hover: hover)` automatically) | Violates **Hover effects only on hover-capable pointers**. On touch devices, `:hover` latches after a tap and reads as a stuck selected/active state across buttons, dropdown items, sprint rows, and lightbox close controls. |
| `MEDIUM` | `theme-taiga.css` (global interactive buttons/controls across `/kanban`, `/backlog`, `/us/4`, overlays) | `0` occurrences of `-webkit-tap-highlight-color` anywhere in `theme-taiga.css` | Set `-webkit-tap-highlight-color: transparent;` on custom-pressed buttons and controls | Violates **Hover effects only on hover-capable pointers**. On mobile WebKit/Chromium browsers, the default gray tap flash doubles over custom active/pressed visual feedback. |

### Principle 2: Contain Scroll Inside Overlays

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `MEDIUM` | `/kanban`, `/backlog`, `/us/4`, overlays — `tg-filter` (`overflow-y: auto; max-height: 100%; min-height: 100%`), `.filter-list` (`overflow-y: auto; padding: .5rem 0`), `.kanban-table-body .taskboard-column` (`overflow-x: hidden; overflow-y: auto; contain: content`), `.kanban-table-swimlane` (`overflow: auto`), `.lightbox-generic-form .attachment-body` (`max-height: 7.5rem; overflow-y: auto`), `.lightbox-display-historic .history-wrapper` (`max-height: 600px; overflow-x: hidden; overflow-y: auto`), `.topnav-dropdown-wrapper .navbar-dropdown-notifications .notifications-list` (`max-height: 400px; overflow-y: auto`), `.lb-select-user-form .lb-select-user-list` (`max-height: 28.5rem; overflow-y: auto`), Angular shell `.nav-wrapper[_ngcontent-vxm-c17]` (`overflow-x: hidden; overflow-y: auto`) | `0` rules declaring `overscroll-behavior` or `overscroll-behavior-y` anywhere in `theme-taiga.css` or `<head> <style>` blocks | Add `overscroll-behavior: contain;` to all scrollable dialogs, drawers, dropdown menus, notification lists, filter panels, and scrollable board columns | Violates **Contain scroll inside overlays**. Scrolling past the end of an overlay, dropdown, or filter drawer chains scroll momentum into the page behind, causing disorienting background movement. |

### Principle 3: Outer Radius Equals Inner Radius Plus Padding

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `MEDIUM` | `/project/another-taiga-front/kanban` — `.kanban-table-body .taskboard-column` > `.card` | Outer `.taskboard-column`: `border-radius: 4px; padding: 16px; border: 0`; inner `.card`: `border-radius: 4px; margin: 1rem` (equal `4px` inner/outer radius despite `16px` padding; delta `-16px`) | Compute concentric radius `R_outer = R_inner + padding + borderWidth` = `4px + 16px + 0px = 20px` (or adjust padding/inner radius together so `padding <= 24px` remains concentric) | Violates **Outer radius equals inner radius plus padding**. Matching `4px` radii across a `16px` inset produce visibly pinched corners where the inner card curve fights the outer column curve. |
| `MEDIUM` | `/project/another-taiga-front/kanban` & `/backlog` — `.pop-status`, `.pop-points`, `.watch-options`, `.bulk-status-option-wrapper` | Container: `border-radius: 4px; border: 1px solid #d8dee9; padding: .5rem` (`8px`); child `<li>`/`<a>`: `border-radius: 0` | Give child rows an inner radius and set outer radius to `R_inner + 8px + 1px` (e.g., `R_inner: 4px` → `R_outer: 13px`, or `R_inner: 6px` → `R_outer: 15px`) | Violates **Outer radius equals inner radius plus padding**. Sharp `0px` hover/selection bands inside rounded, padded popovers break corner harmony on interactive menus. |
| `LOW` | `/project/another-taiga-front/kanban` — `.kanban-table-header .task-colum-name` & `.btn-filter` > `.selected-filters` & `.lightbox-generic-bulk .bulk-status-selector` | `.task-colum-name`: `border-radius: 4px 4px 0 0; padding: 0 .75rem`; `.btn-filter`: `border-radius: 4px; padding: .5rem .5rem` (`8px`) wrapping circular `.selected-filters` (`border-radius: 50%; width: 1rem; height: 1rem`); `.bulk-status-selector`: `border-radius: 3px; border: 2px solid transparent; padding: .25rem 1rem` | Align container top corners to match column body radius (`20px` if column body is `20px`); treat badge pills as standalone overlays or align concentric radius tokens consistently (`3px` vs `4px` standardization) | Violates **Outer radius equals inner radius plus padding** and token consistency (mixing `3px` and `4px` radii for similar interactive controls on the same surface). |

### Principle 4: Shadows for Elevation, Borders for Structure (and `forced-colors` Safety)

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `MEDIUM` | `/project/another-taiga-front/kanban` — `.kanban-table-body .kanban-task-selected.card:not(.gu-transit-multi)` | `box-shadow: 0 0 0 1px #5cbaa9, 2px 2px 4px #c5c7d3` with **no** `border: 1px solid transparent`; `0` `@media (forced-colors: active)` rules in stylesheet | Add `border: 1px solid transparent;` alongside the `box-shadow` ring (and preserve a structural edge in `forced-colors` mode) | Violates **Shadows for elevation, borders for structure**. Forced-colors mode strips every `box-shadow`, erasing the `1px` selection ring completely unless a transparent `1px` border reserves the edge. |
| `MEDIUM` | `/kanban`, `/backlog`, `/us/4`, overlays — `.card`, `.backlog-table-body .pop-status`, `.watch-options`, `.ticket-estimation .popover`, `.tags-table .mix-tags .popover`, `.sprints .sprint-progress-bar`, `.backlog-table-body .row.gu-mirror`, `.kanban-filter tg-filter`, `.issue-container .filters-bar tg-filter` (`71` total `box-shadow` declarations) | Inconsistent mix of heavy solid/tinted borders + directional hex/rgba shadows: `.card { box-shadow: 4px 4px 8px rgba(216,222,233,.5) }`, `.pop-status`/`.watch-options`/`.popover { border: 1px solid #d8dee9; box-shadow: 4px 4px 8px rgba(46,52,64,.1) }`, `.row.gu-mirror { box-shadow: 1px 1px 10px rgba(0,0,0,.1) }`, `.kanban-filter tg-filter { border: 1px solid #eceff4; box-shadow: none }`, `.sprint-progress-bar { box-shadow: inset -2px 1px 3px rgba(46,52,64,.2) }` | Standardize elevation on exact OKLCH layered `--shadow-border` tokens paired with `border: 1px solid transparent` — light mode: `0px 0px 0px 1px oklch(0 0 0 / 0.06), 0px 1px 2px -1px oklch(0 0 0 / 0.06), 0px 2px 4px 0px oklch(0 0 0 / 0.04)` (hover: `0.08 / 0.08 / 0.06`); dark mode: `0 0 0 1px oklch(1 0 0 / 0.08)` (hover: `0.13`) | Violates **Shadows for elevation, borders for structure**. Combining opaque `#d8dee9`/`#eceff4` borders with offset `rgba(...)` shadows creates double-edge visual clutter and cannot adapt cleanly to dark backgrounds. |

### Principle 5: Align Optically Where Geometry Looks Off & Outline Images in Pure Black or White

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `LOW` | `/kanban`, `/backlog`, `/us/4` — `.btn-small`, `.btn-big`, `.btn-filter`, `.btn-icon`, `.btn-board` | Symmetric inline padding on icon+text buttons: `.btn-small { padding: .45rem 1rem }` (`tg-svg` `margin-right: .5rem`), `.btn-big { padding: .75rem 1.5rem }` (`margin-right: .4rem`), `.btn-filter { padding: .5rem .5rem }` (live box `77.96×36.78px`, `margin-right: .25rem`), `.btn-icon { padding: .5rem }`, `.btn-board { padding: .25rem }` | Start the icon side at `2px` less inline padding than the text side (e.g., `padding-inline-start: calc(1rem - 2px); padding-inline-end: 1rem;` for leading-icon `.btn-small`), then verify optically | Violates **Align optically where geometry looks off**. Equal inline padding makes the icon side feel visually heavier and pushed outward compared to the text side. |
| `LOW` | `/kanban` (`10` `<img>`), `/us/4` (`3` `<img>`) — top-right avatar `32×32` (`user-avatar-05`), sidebar project logo `24×24` (`project-logo-03.png`), unassigned `30×30` (`unnamed.png`), `.avatar img`, `.ticket-created-by .user-avatar img`, `.admin-membership-table .avatar img` | Global `img { border: 0 }`; **no `outline` on any `<img>`**; `.avatar img { border: 2px solid #fff; border-radius: 8%; width: 100% }`; `.ticket-created-by .user-avatar img { border-radius: 50%; max-width: 2rem; max-height: 2rem }`; `.admin-membership-table .avatar img { border-radius: 4px; width: 50px }` | Add `outline: 1px solid oklch(0 0 0 / 0.1); outline-offset: -1px;` (dark mode: `oklch(1 0 0 / 0.1)`) on content images and avatars; skip transparent logos/illustrations | Violates **Outline images in pure black or white**. Without a `1px` inset pure-black/white outline, light-edged avatars melt into white surfaces without a clean frame. Hard `2px solid #fff` borders add box-size/tint artifacts instead of a subtle inset edge. |

### Principle 6: Match Icon Stroke to Text Weight & One SVG, Recolored Per State

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| `MEDIUM` | `/kanban`, `/backlog`, `/us/4`, `/epics` — legacy AngularJS `<tg-svg><svg class="icon icon-*"><use xlink:href="#icon-*"></use></svg></tg-svg>` (`154`-node / `152` `<symbol>` sprite) vs Angular shell sidebar `.ng-tns-c17-0` standalone inline `<svg>` (`24×24`, `16×24`) | Two separate icon pipelines rendered on the same authenticated screen (sprite `<use>` inside main workspace + standalone inline `<svg>` inside left Angular shell sidebar) | Standardize on a single SVG icon library and rendering mechanism per surface (in `another-taiga-front`: `lucide-react` with shared `<Icon />` wrapper) | Violates **Match icon stroke to text weight** (*one library per surface*). Mixing two icon sources produces mismatched stroke geometry, grid alignment, and optical weight between navigation and content toolbars. |
| `MEDIUM` | `theme-taiga.css` — icon fill/stroke rules across `/kanban`, `/backlog`, `/us/4` (e.g., swimlane manager `13px` stroke icons and state/action rules) | `fill: currentColor` is used on `.btn-*`, `.detail-status .icon-arrow-down`, `.relate-to-epic-button .icon-epics`, **but** hardcoded hex colors are scattered across rules: `fill: #008aa8`, `fill: #5a5b72`, `fill: #70728f`, `fill: #e44057`, `fill: #d8dee9`, and swimlane `13px` stroke icons hardcode `fill: none; stroke: #d8dee9` | Use `fill="currentColor"` / `stroke="currentColor"` on every SVG icon and drive default/hover/active/disabled states strictly via CSS `color` and `opacity` tokens | Violates **One SVG, recolored per state**. Hardcoded hex fills/strokes break state inheritance, force redundant per-selector overrides, and block seamless light/dark theme switching. |
| `MEDIUM` | `theme-taiga.css` — global `svg` (`1rem×1rem` / `16×16`), `.icon-search` (`14×16`), top nav icons (`20.79×20.79`), folder icons (`14.39×14.39`), swimlane manager (`13px` stroke icons) | Fractional non-grid render sizes (`20.79px`, `14.39px`, `14×16`, `13px`) with no `vector-effect: non-scaling-stroke` or weight-matched stroke table | Snap icons to integer grid sizes (`16`/`20`/`24`) and match rendered stroke width to adjacent text weight (`400 → 1.5px`, `500–600 → 2px`, `700 → 2.5px`) using `absoluteStrokeWidth` or `vector-effect: non-scaling-stroke` | Violates **Match icon stroke to text weight** and **Design at render size**. Fractional pixel sizes land off the pixel grid and soften edges; uncompensated `viewBox` scaling thins strokes below target weights. |
| `LOW` | `theme-taiga.css` — `216` `.rtl ...` class-scoped rules (e.g., `.rtl .navbar .nav-right .user-avatar`, `.rtl .main-nav li:hover .helper`) | Uses `.rtl` ancestor class overrides and selective logical properties instead of `[dir="rtl"]` attribute selectors with explicit directional-icon mirroring | Scope directional icon mirroring strictly under `[dir="rtl"]` (`scale: -1 1` / `rtl:-scale-x-100`) only for reading-direction icons (arrows, chevrons, lists, indent, send), leaving logos, checkmarks, physical objects, and media playback unflipped | Violates **Icons in RTL**. Using `.rtl` class overrides diverges from standard HTML `dir="rtl"` semantics and increases risk of double-flipping or failing to flip directional icons when swapping locales (`ar`, `fa`, `he` listed in `/conf.json`). |

---

## 5. Out-of-Scope Higher-Priority Interaction / Layout / Accessibility / Typography Blockers

Per `better-ui/SKILL.md`, a surface/icon polish finding never outranks a broken interaction, accessibility defect, or layout/typography failure. These observed live defects belong to sibling disciplines and must be resolved as higher priority in `another-taiga-front`:

| Discipline | Location | Observed Evidence | Impact |
| --- | --- | --- | --- |
| Typography (`better-typography`) | `theme-taiga.css` (global: `#ref`, story points, WIP limits, counts) | `0` rules declaring `tabular-nums` or `font-variant-numeric` | Proportional digits cause horizontal jitter across Kanban counts, Backlog points, and velocity/sprint tables. |
| Accessibility (`better-accessibility`) | `theme-taiga.css` (global buttons, text/search inputs) | `0` `:focus-visible` rules; global `:focus` is `outline: 1px dotted #008aa8`, overridden by `outline: 0` on text/search inputs and `border: 0` on buttons | Keyboard users lose clear, high-contrast focus indicators on form inputs and action buttons. |
| Accessibility / Interaction (`better-accessibility`) | Overlays (`.lightbox`) | `.lightbox` uses `position: fixed; inset: 0; background: rgba(255,255,255,.95)` without a dedicated scroll/focus-trap container on the outer dialog | Focus can escape modal dialogs into the underlying Kanban/Backlog page, and scrolling behavior lacks containment. |
| Network / Stability | All authenticated navigations | Persistent HTTP `404` on `GET /api/v1/user-storage/ffdb3b148eeba93acce74fd55950f0f657ed2c45` on every route transition | Pollutes console/network telemetry and adds unnecessary wasted round-trips during page loads. |
| CORS / Protocol Interop | `/api/v1/userstories` response headers | `access-control-expose-headers` observed truncated at 256 chars (`...taiga-info-usersto`) | Cross-origin frontends relying on full `taiga-info-*` header names must guard against truncation or serve same-origin behind Nginx reverse proxy. |
| Localization / Layout (`better-layout`) | `/project/another-taiga-front/kanban` | Mixed English `"Add new bulk"` alongside Chinese `"新建"` / `"隐藏栏位"`; `.us-epic-container` / `.card-epic` titles truncate with ellipsis at ~20 chars | Inconsistent language breaks visual trust; aggressive truncation hides Epic identity inside compact cards. |

---

## 6. Verification & `Not Verified` Matrix

| Check | Status | Notes |
| --- | --- | --- |
| Live `/conf.json` inspection | Verified | HTTP `200`, `themes: ["taiga"]`, `eventsHeartbeatIntervalTime: 60000`, `rtlLanguages: ["ar","fa","he"]`. |
| Live `/api/v1/userstories` headers | Verified | Paginated (`x-paginated: "true"`, `x-paginated-by: "30"`) and unpaginated (`x-disable-pagination`) variants captured. |
| Light mode (`taiga`) CSSOM `:hover` audit | Verified | `0 / 531` rules wrapped in `@media (hover: hover)` / `@media (any-hover: ...)`. |
| Light mode `overscroll-behavior` / `forced-colors` / tap highlight | Verified | `0` rules for each in `theme-taiga.css` and `<head> <style>` blocks. |
| Authenticated surfaces (`/kanban`, `/backlog`, `/us/4`, `/epics`, `tg-filter`, `tg-lightbox`) | Verified | DOM structure, bounding boxes, images (`10` on `/kanban`, `3` on `/us/4`), and CSS rules inspected. |
| **Dark mode checks (all 5 `better-ui` dimensions)** | **`Not verified`** | Live instance only ships `themes: ["taiga"]`; no dark theme exists in `/conf.json` or `/user-settings/user-profile`. |
| **Live JS `getComputedStyle()` / `localStorage` runtime reads** | **`Not verified`** | Disabled by browser sandbox (`page.evaluate()` blocked); values derived from verbatim live stylesheet CSSOM + box inspection. |
| **Live interactive hover / pressed / focus / empty / loading visual states** | **`Not verified`** | Not walked via live pointer/keyboard mutation matrix in both themes. |
| **Outline-default vs fill-active icon state pairs** | **`Not verified`** | Not systematically enumerated across all `152` `<symbol>` sprite entries. |
| **Rendered SVG stroke width vs adjacent font weight (per-icon)** | **`Not verified`** | `viewBox`-scaled effective stroke width for individual sprite symbols requires DOM `getComputedStyle()` + SVG geometry traversal outside current sandbox. |
| **Live RTL layout rendering (`ar` / `fa` / `he`)** | **`Not verified`** | Only `.rtl` CSS rule count (`216`) inspected; instance UI remained in `zh-hans`. |

---

## Verdict: **Block**

**Decision:** **`Block`** — per `better-ui/reporting.md`, any unresolved `HIGH` finding blocks approval. Upstream `theme-taiga.css` leaves **`0 / 531` `:hover` rules wrapped in `@media (hover: hover)`** (causing sticky hover latching on touch devices), alongside `MEDIUM` scroll-chaining, concentric-radius, `forced-colors` shadow-ring, elevation consistency, and icon-craft defects. Dark mode and runtime `page.evaluate()` states remain explicitly `Not verified`.

For `another-taiga-front`, these findings serve as mandatory day-one architecture requirements encoded into `docs/adr/0001-tech-stack-and-architecture.md` (Tailwind CSS v4 native `@media (hover: hover)`, OKLCH dual-theme `--shadow-border` + `border: 1px solid transparent`, `overscroll-behavior: contain`, concentric radius tokens, `1px` `-1px` inset image outlines, and single-library `lucide-react` `currentColor` icons with `absoluteStrokeWidth`).
