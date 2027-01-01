# ADR-0001: Tech Stack & Reference Architecture for `another-taiga-front`

- **Status:** Accepted
- **Date:** 2026-12-31
- **Decision Makers:** `another-taiga-front` Architecture Working Group
- **Target Backend:** **Taiga 6** (`taiga-back` `/api/v1/` REST API + `taiga-events` WebSocket broker + `taiga-docker` drop-in container contract)
- **Disambiguation:** This ADR targets **Taiga 6 (`kaleidos-ventures/taiga-back` + `taiga-events`)** strictly. It does **not** target Tenzu (`taiga-next`) or Tinkoff's Angular library (`Taiga UI`).
- **License & Clean-Room Boundary:** MIT License; clean-room specification-only rewrite consuming public interoperability interfaces (`/conf.json`, `/api/v1/*`, HTTP pagination headers, `taiga-events` JSON frames). Zero upstream `taiga-front` assets or source code are copied or translated.

---

## Context & Architectural Constraints

`another-taiga-front` is a modern, high-craft, zero-backend-intrusion **container-image drop-in replacement** for upstream `taiga-front` inside existing `taiga-docker` deployments. Every architectural choice must satisfy five non-negotiable constraints:

1. **Zero-Rebuild Runtime Configuration (`/conf.json` Life-or-Death Contract):** Existing operators deploy a single pre-built Docker image across staging, self-hosted, and air-gapped environments by bind-mounting `./conf.json:/usr/share/nginx/html/conf.json:ro` or injecting `TAIGA_*` environment variables at container startup. No image rebuild per environment is acceptable.
2. **Existing Taiga 6 Wire Protocol Fidelity:** `taiga-back` exposes `/api/v1/` with JWT authentication (`POST /api/v1/auth` and `POST /api/v1/auth/refresh`), response-header pagination (`x-paginated*`), opt-out unpaginated requests (`x-disable-pagination: "true"`), and **optimistic concurrency control (OCC) signaled via HTTP `400 Bad Request` (`body.version`)** rather than `409`/`412`.
3. **Realtime Synchronization via `taiga-events`:** Live collaboration runs over a stateful RabbitMQ-backed WebSocket protocol (`cmd: "auth" | "ping" | "pong" | "subscribe" | "unsubscribe"` and `changes.project.<id>.<entity>` routing keys) requiring tab-scoped `sessionId` echo suppression and `version` high-water-mark reconciliation.
4. **High-Density Agile Workloads:** 2D Kanban (`Swimlane × Status`), multi-sprint Backlogs with hundreds to thousands of User Stories, URL-synced Peek Drawers, and lossless Markdown descriptions must stay responsive (60 fps drag/scroll) and keyboard-accessible without corrupting stored `taiga-back` payloads.
5. **Native `better-ui` Visual Craft Compliance:** The UI foundation must encode concentric radii, OKLCH dual-theme elevation/borders, `forced-colors` fallbacks, `@media (hover: hover)` gating, `overscroll-behavior: contain`, optical padding/outlines, and weight-matched icon strokes at the primitive level—not via ad-hoc overrides.

Each section below records **one single unambiguous committed decision**, its exact implementation contract, a **Steelman stress test** presenting the strongest argument for the top rejected alternative before proving why it loses, and explicit **quantitative / architectural failure boundary conditions**.

---

## Decision 1: Deployment Topology & Runtime (`conf.json` Zero-Rebuild Constraint)

### Committed Choice
**Vite 6 + React 19 + TypeScript 5.8 pure static SPA served by a rootless `nginx:alpine` container image (< 25 MB compressed / image budget).**

### Architecture & Dual-Mode `taiga-docker` Drop-In Contract

#### 1. Dual-Mode Container Startup (Bind-Mount + `TAIGA_*` `envsubst`)
The container supports both legacy `taiga-docker` bind-mounts and modern 12-factor environment variable injection **without rebuilding**:

- **Mode A — Legacy Bind-Mount (Highest Precedence):**
  ```yaml
  services:
    taiga-front:
      image: ghcr.io/<org>/another-taiga-front:latest
      volumes:
        - ./conf.json:/usr/share/nginx/html/conf.json:ro
  ```
- **Mode B — `TAIGA_*` Envsubst Template Rendering:**
  An entrypoint script at `/docker-entrypoint.d/30-taiga-conf-envsubst.sh` runs under the official `nginx:alpine` entrypoint mechanism before Nginx starts:
  ```sh
  #!/bin/sh
  set -eu

  CONF_PATH="/usr/share/nginx/html/conf.json"
  TEMPLATE_PATH="/etc/taiga/conf.json.template"

  # Skip overwrite whenever an operator bind-mounts or pre-supplies conf.json
  if [ -f "$CONF_PATH" ]; then
    echo "[taiga-conf] Existing $CONF_PATH detected (bind-mount or pre-seeded). Skipping envsubst."
    exit 0
  fi

  # Render only explicitly allow-listed TAIGA_* variables to avoid clobbering JSON literals
  envsubst '${TAIGA_API_URL} ${TAIGA_EVENTS_URL} ${TAIGA_EVENTS_MAX_MISSED_HEARTBEATS} ${TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME} ${TAIGA_EVENTS_RECONNECT_TRY_INTERVAL} ${TAIGA_DEFAULT_LANGUAGE} ${TAIGA_PUBLIC_REGISTER_ENABLED} ${TAIGA_ENABLE_LDAP} ${TAIGA_ENABLE_OAUTH} ${TAIGA_MAX_UPLOAD_FILE_SIZE}' \
    < "$TEMPLATE_PATH" > "$CONF_PATH"
  ```
  - Rootless execution: the container runs as UID `101` (`nginx`) with `conf.json` written to a writable `emptyDir` / container layer path only when not bind-mounted read-only. In Kubernetes/Docker read-only rootfs mode, operators mount `/usr/share/nginx/html/conf.json:ro` directly or mount an init-generated `ConfigMap`.
  - Upstream `taiga-docker` zero-config env fallback (`v0.2.0`): when `TAIGA_API_URL` / `TAIGA_EVENTS_URL` are omitted, `30-taiga-conf-envsubst.sh` automatically derives `"${TAIGA_URL}${TAIGA_SUBPATH}/api/v1/"` and `"${TAIGA_WEBSOCKETS_URL}${TAIGA_SUBPATH}/events"` from standard `taiga-docker` compose variables, and supports optional `TAIGA_LEGACY_URL` (`conf.json.legacyUrl`) so `"Open in Legacy Taiga"` can target a secondary legacy frontend origin after primary domain cutover.

#### 2. Strict Nginx Routing Guard for `/conf.json`
Without an exact-match location rule, a missing `conf.json` silently falls through to `try_files $uri /index.html` and returns HTTP `200 OK` with HTML instead of JSON—causing opaque boot crashes. Our Nginx config enforces:

```nginx
server {
    listen 8080;
    root /usr/share/nginx/html;
    index index.html;

    # Never fall back to index.html for runtime config; never cache across deploys
    location = /conf.json {
        try_files /conf.json =404;
        default_type application/json;
        add_header Cache-Control "no-store, no-cache, must-revalidate" always;
        add_header Pragma "no-cache" always;
    }

    # Content-hashed static assets: immutable long-term caching
    location /assets/ {
        try_files $uri =404;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
    }

    # SPA fallback for client routes only
    location / {
        try_files $uri $uri/ /index.html;
        add_header Cache-Control "no-cache" always;
    }
}
```

#### 3. Pre-Render Runtime Bootloader & Zod Validation
`src/main.tsx` **must** fetch and validate `/conf.json` before creating the API client, WebSocket client, i18n runtime, or TanStack Router:

```ts
// src/config/runtimeConfig.ts
import { z } from 'zod';

export const RuntimeConfigSchema = z.object({
  api: z.string().min(1), // e.g. "https://taiga.example.com/api/v1/" or "/api/v1/"
  eventsUrl: z.string().min(1).nullable().default(null),
  eventsMaxMissedHeartbeats: z.number().int().positive().default(5),
  eventsHeartbeatIntervalTime: z.number().int().positive().default(60_000),
  eventsReconnectTryInterval: z.number().int().positive().default(10_000),
  defaultLanguage: z.string().min(2).default('en'),
  publicRegisterEnabled: z.boolean().default(false),
  loginFormType: z.enum(['normal', 'ldap']).default('normal'),
  contribPlugins: z.array(z.string()).default([]),
  maxUploadFileSize: z.number().int().positive().nullable().default(null),
  // OAuth / SSO plugin flags (optional per deployment)
  enableGithubAuth: z.boolean().optional(),
  enableGitlabAuth: z.boolean().optional(),
  enableOidcAuth: z.boolean().optional(),
});

export type RuntimeConfig = z.infer<typeof RuntimeConfigSchema>;

export async function loadRuntimeConfig(): Promise<RuntimeConfig> {
  const res = await fetch('/conf.json', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Failed to load /conf.json (HTTP ${res.status})`);
  }
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      `Invalid /conf.json content-type "${contentType}" (check Nginx try_files =404 rule)`
    );
  }
  const raw: unknown = await res.json();
  return RuntimeConfigSchema.parse(raw);
}
```

If `loadRuntimeConfig()` throws (missing file, malformed JSON, schema violation), the bootloader renders a zero-dependency inline error screen displaying the exact failing key or HTTP status—never a blank white screen.

### Steelman Stress Test: Next.js App Router (Standalone Node SSR & `output: 'export'`)

| Dimension | Strongest Case for Next.js App Router | Why It Fails for Drop-In `taiga-docker` |
|---|---|---|
| **Build-time vs Runtime Config** | With Standalone Node SSR, Server Components can read `process.env` at request time and stream config into the HTML payload without an extra client fetch. | Most teams instinctively use `NEXT_PUBLIC_*`, which Next.js statically inlines at `next build` time—breaking zero-rebuild multi-environment image promotion. Even with dynamic SSR, Taiga operators mount `/usr/share/nginx/html/conf.json:ro`, not a Node `.env` contract. |
| **Static Export (`output: 'export'`)** | Emits static HTML/JS/CSS that Nginx can serve with zero Node process. | Disables Server Components, Route Handlers, Middleware, and dynamic `[slug]` routes without `generateStaticParams`—eliminating every reason to adopt Next.js while keeping Next.js bundler/router complexity. |
| **Runtime Footprint & Operations** | Node SSR enables streaming HTML, edge caching, and server-side BFF proxying for cookie-based auth. | Taiga 6 is an authenticated SPA using client-held JWTs against an existing `taiga-back` API gateway. Adding a Node 20/22 server (~150–250 MB image, 80–200 MB idle RSS, event-loop health checks) introduces a redundant runtime tier where Nginx serves static files in < 25 MB image size and ~5 MB RSS. |
| **SEO / Initial HTML** | SSR produces crawlable HTML for public pages. | Agile Kanban boards, Backlogs, and private Sprint drawers sit behind authentication; search-engine indexing is irrelevant for the core product. |

### Exact Failure Boundary Conditions
- **Trigger to Revisit:** Only if `another-taiga-front` expands into a public, SEO-critical marketing/documentation portal or requires a BFF layer to terminate `HttpOnly` cookie sessions because `taiga-back` drops client-JWT support.
- **Immediate Hard Failure Condition:** Image size exceeds **25 MB** compressed, `/conf.json` returns `text/html` on 404, or any environment URL (`api`, `eventsUrl`) is statically compiled into `dist/assets/*.js`.

---

## Decision 2: API Contract & Transport Layer (`/api/v1/`)

### Committed Choice
**`ky` (Fetch-native HTTP client with hooks) + `zod` runtime boundary schemas.**

### Architecture & Taiga 6 Protocol Contract

#### 1. Typed Pagination Header Parser & Guarded `x-disable-pagination`
`taiga-back` returns paginated collections as bare JSON arrays with metadata strictly in HTTP response headers. Every list request flows through a typed envelope parser:

```ts
// src/api/pagination.ts
import { z } from 'zod';

export interface PaginationMeta {
  paginated: boolean;
  paginatedBy: number | null;
  count: number | null;
  current: number | null;
  next: string | null;
  prev: string | null;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: PaginationMeta;
}

function parseIntHeader(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parsePaginationHeaders(headers: Headers): PaginationMeta {
  const rawPaginated = headers.get('x-paginated');
  return {
    paginated: rawPaginated === 'true',
    paginatedBy: parseIntHeader(headers.get('x-paginated-by')),
    count: parseIntHeader(headers.get('x-pagination-count')),
    current: parseIntHeader(headers.get('x-pagination-current')),
    next: headers.get('x-pagination-next'),
    prev: headers.get('x-pagination-prev'),
  };
}

export async function fetchPaginated<T>(
  responsePromise: Promise<Response>,
  itemSchema: z.ZodType<T>
): Promise<PaginatedResult<T>> {
  const res = await responsePromise;
  const raw: unknown = await res.json();
  const items = z.array(itemSchema).parse(raw);
  return { items, meta: parsePaginationHeaders(res.headers) };
}
```

- **CORS Contract Requirement:** Cross-origin deployments (where the SPA origin differs from `conf.json.api`) **must** expose pagination headers via `Access-Control-Expose-Headers: x-paginated, x-paginated-by, x-pagination-count, x-pagination-current, x-pagination-next, x-pagination-prev`. When `meta.paginated` is unexpectedly `false` or all numeric headers are `null` on a cross-origin request, the client logs a diagnostic warning identifying the missing CORS expose header.
- **Guarded `x-disable-pagination: "true"` Helper:**
  Unpaginated fetches (used for full Kanban column loads or client-side reference lookup) use a guarded helper enforcing `maxUnpaginatedThreshold` (default **1,500 items**):
  1. First issue a lightweight `HEAD` or page-1 request (or reuse cached `x-pagination-count`).
  2. If `count !== null && count > maxUnpaginatedThreshold`, **do not** send `x-disable-pagination: "true"`; fall back automatically to bounded sequential/concurrent page fetching (`page=1..N`, concurrency cap `3`) to prevent browser OOM and backend worker stalls.

#### 2. Single-Flight Promise Mutex JWT Refresh on HTTP `401`
- Authentication supports `POST /api/v1/auth` with `{ type: "normal" | "ldap" | ..., username, password }` and OAuth provider flows driven by `conf.json`.
- On any `401 Unauthorized` (excluding `/auth` and `/auth/refresh` themselves), a `ky` `afterResponse` hook acquires a **single-flight module-level Promise mutex**:

```ts
// src/api/authRefresh.ts
let refreshInFlight: Promise<AuthTokens> | null = null;

export async function refreshTokensSingleFlight(
  refreshToken: string,
  baseApiUrl: string
): Promise<AuthTokens> {
  if (!refreshInFlight) {
    refreshInFlight = fetch(`${baseApiUrl.replace(/\/$/, '')}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh: refreshToken }),
    })
      .then(async (res) => {
        if (!res.ok) throw new AuthRefreshExpiredError(res.status);
        return AuthTokensSchema.parse(await res.json()); // { auth_token, refresh }
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}
```

- Concurrent requests receiving `401` all `await` the same `refreshInFlight` promise; once resolved, each retries once with the new `Authorization: Bearer <auth_token>` header.
- If refresh fails (expired/revoked refresh token), local tokens are cleared and the router redirects cleanly to `/login?next=<encodedPath>`.

#### 3. HTTP `400 Bad Request` (`body.version`) OCC Interceptor & 3-Way Field Rebase
Taiga 6 rejects stale `PATCH` / `PUT` writes with **HTTP `400 Bad Request`** containing a `version` validation error (e.g. `{ "version": ["Version doesn't match the current one"] }`). Some reverse proxies or future versions may also return `409 Conflict` or `412 Precondition Failed`; the interceptor handles all three defensively.

On an OCC conflict, the interceptor runs a **3-way field diff** across `(baseSnapshot, localPatch, latestServer)`:

1. Fetch `latestServer` via `GET /api/v1/<resource>/<id>`.
2. Partition modified keys into:
   - `serverChangedKeys`: keys where `latestServer[k] !== baseSnapshot[k]` (deep-equal for arrays/objects).
   - `localChangedKeys`: keys present in `localPatch` where `localPatch[k] !== baseSnapshot[k]`.
   - `overlappingKeys`: intersection `serverChangedKeys ∩ localChangedKeys`.
3. **Disjoint-Field Auto-Rebase (`overlappingKeys.length === 0`):** Silently retry the `PATCH` once with `{ ...localPatch, version: latestServer.version }`, update TanStack Query cache with the server response, and emit a non-blocking toast (`"Updated with latest changes"`).
4. **Same-Field Conflict (`overlappingKeys.length > 0`):** Abort automatic retry and throw a typed `OccConflictError({ resource, baseSnapshot, localPatch, latestServer, overlappingKeys })`. The UI presents an interactive conflict modal showing *Yours* vs *Theirs* for each overlapping key so the user can choose per field without losing edits.

### Steelman Stress Test: `openapi-fetch` + Generated Client vs `axios`

| Alternative | Strongest Case | Why It Fails for `taiga-back` v6 |
|---|---|---|
| **`openapi-fetch` + Generated OpenAPI Client** | Compile-time type safety derived directly from a backend OpenAPI spec eliminates manual DTO drift. | **Taiga 6 has no complete, maintained, authoritative OpenAPI 3.x specification** covering `x-paginated*` headers, `x-disable-pagination`, custom attributes, dynamic filters, and HTTP `400` `version` OCC error shapes. Attempting codegen produces either brittle hand-patched specs or `unknown` escape hatches with zero runtime validation against self-hosted backend version drift (Taiga 6.0 vs 6.7 vs 6.8). |
| **`axios`** | Ubiquitous ecosystem, mature interceptor ergonomics, built-in upload progress events (`onUploadProgress`). | Larger bundle (~14–16 kB gzipped vs `ky` ~4 kB gzipped), non-native `XMLHttpRequest` default under browser runtimes, and lacks Fetch-native `AbortSignal` / `Response` streaming ergonomics. Attachment upload progress is cleanly isolated in a tiny `XMLHttpRequest` helper used only by the attachment uploader. |

### Exact Failure Boundary Conditions
- **Trigger to Revisit:** `taiga-back` publishes an official, CI-validated OpenAPI 3.1 schema covering all `/api/v1/*` endpoints, response headers, and error envelopes—at which point Zod schemas can be generated from OpenAPI while keeping `ky` as the runtime transport.
- **Immediate Hard Failure Condition:** Any endpoint bypassing Zod parsing on mutation/query boundaries, concurrent `401` responses triggering `> 1` `POST /api/v1/auth/refresh` call, or an unguarded `x-disable-pagination: "true"` fetch invoked when `x-pagination-count > 1500`.

---

## Decision 3: Server State Cache & `taiga-events` WebSocket Realtime Sync

### Committed Choice
**TanStack Query v5 + dedicated finite-state-machine `TaigaEventsClient`.**

### Architecture & Protocol State Machine

#### 1. `TaigaEventsClient` Lifecycle & Wire Protocol
`TaigaEventsClient` is a framework-agnostic TypeScript state machine (`IDLE → CONNECTING → AUTHENTICATING → OPEN → RECONNECTING → CLOSED`) instantiated after `loadRuntimeConfig()` when `config.eventsUrl` is non-null:

- **Tab-Unique Session Identity:** `const localSessionId = crypto.randomUUID()` generated once per browser tab.
- **Authentication Handshake (on `ws.onopen`):**
  ```json
  { "cmd": "auth", "data": { "token": "<jwt_auth_token>", "sessionId": "<localSessionId>" } }
  ```
- **Heartbeat Driven Strictly by `conf.json`:**
  - Every `eventsHeartbeatIntervalTime` ms (default `60_000`), send `{ "cmd": "ping" }`.
  - Expect `{ "cmd": "pong" }`; reset `missedHeartbeats = 0` on receipt.
  - Increment `missedHeartbeats` on timeout; once `missedHeartbeats >= eventsMaxMissedHeartbeats` (default `5`), force-close the socket and transition to `RECONNECTING`.
- **Jittered Reconnect:**
  - Base interval from `eventsReconnectTryInterval` (default `10_000` ms) with bounded exponential backoff + full jitter (`min(base * 2^attempt, 60_000) * random(0.5, 1.0)`).
  - On reconnect, re-send `{ cmd: "auth", ... }` and re-subscribe all currently active reference-counted routing keys.
- **Route-Scoped Reference-Counted Subscriptions:**
  A `Map<string, number>` tracks active UI consumers per `routing_key` (e.g., `changes.project.<projectId>.userstories`, `changes.project.<projectId>.tasks`, `changes.project.<projectId>.epics`):
  - `subscribe(key)`: increments refcount; emits `{ "cmd": "subscribe", "routing_key": key }` **only on `0 → 1`**.
  - `unsubscribe(key)`: decrements refcount; emits `{ "cmd": "unsubscribe", "routing_key": key }` **only on `1 → 0`**.
  - Navigating away from a project cleanly drops subscriptions so background projects stop pushing noise frames.

#### 2. Cache Reconciliation Rules (Zero Ghost Cards / Zero Jitter)
Every incoming event message passes three ordered guards before touching TanStack Query v5:

1. **Self-Echo Suppression:** If `event.data.session_id === localSessionId`, **drop immediately**—the originating tab already applied an optimistic update and will reconcile from its HTTP mutation response.
2. **`version` High-Water-Mark Guard:** Read the cached entity's `version`. If `typeof eventVersion === 'number' && typeof cachedVersion === 'number' && eventVersion <= cachedVersion`, **ignore** the stale or duplicate frame.
3. **Mutation-In-Flight Deferral (Drag-and-Drop Safe):** During an active Kanban drag operation or pending `PATCH` mutation for an entity/column, incoming invalidations are queued into a `pendingInvalidationKeys: Set<QueryKey>` buffer rather than immediately calling `queryClient.invalidateQueries()`. On drag settle + mutation `onSettled`, the buffer flushes in a single batched pass—eliminating mid-drag DOM jumps and lost drop targets.

### Steelman Stress Test: Redux Toolkit (`RTK Query`) & Local-First Sync Engines (`RxDB` / `ElectricSQL`)

| Alternative | Strongest Case | Why It Fails for Taiga 6 Drop-In |
|---|---|---|
| **Redux Toolkit (`RTK Query`)** | Single global store unites server cache, UI state, and middleware listeners with strong DevTools time-travel. | Taiga 6's UI state is mostly ephemeral or URL-synced (filters, drawer peek), while server state dominates. TanStack Query v5 offers lighter boilerplate, first-class per-query optimistic rollback, `gcTime`/`staleTime` tuning, and zero requirement to wrap the app in a global Redux reducer tree. |
| **Local-First Sync Engines (`RxDB` / `ElectricSQL`)** | Instant offline reads/writes, reactive local SQL/NoSQL queries, and multi-tab CRDT-style convergence. | **Architectural mismatch:** `ElectricSQL` requires Postgres logical replication directly against the backend database (violating Zero-Backend-Intrusion). `RxDB` requires custom pull/push replication handlers layered on top of a REST API whose conflict semantics are HTTP `400` `version` OCC—duplicating backend truth inside IndexedDB and risking stale permission leaks across shared workstations. |

### Exact Failure Boundary Conditions
- **Trigger to Revisit:** Offline-first field editing becomes a formal P0 requirement **and** the backend gains CRDT/change-feed cursor endpoints (`/api/v1/sync?since=cursor`).
- **Immediate Hard Failure Condition:** WebSocket leaks unsubscribed routing keys across route transitions (`activeRefCount === 0` still subscribed), self-emitted mutations trigger redundant refetches, or Kanban cards reorder while the pointer is dragging.

---

## Decision 4: Complex Interactive Engines

### 4.1 2D Kanban (`Swimlane × Status`) Drag & Drop

- **Committed Choice:** **`@atlaskit/pragmatic-drag-and-drop`** paired with explicit **accessible keyboard move commands** (context menu + shortcut-driven `Move to Status / Swimlane / Top / Bottom`).
- **Why It Wins:**
  - Framework-agnostic, tiny core (~5 kB gzipped), leverages native HTML5 DnD with custom preview rendering and hitbox edge detection—ideal for **cross-matrix 2D (`Swimlane × Status`) drop targets** where cards move between nested containers.
  - Plays cleanly with `@tanstack/react-virtual` (no React state re-rendering of every draggable wrapper on every pointer frame).
  - Keyboard operations are wired as explicit semantic commands (`aria-label`, live-region announcements via `aria-live="polite"`) rather than fragile simulated pointer moves.
- **Steelman: `@dnd-kit/core`**
  - *Strongest Case:* Pure React hook ergonomics, built-in keyboard sensor, rich community examples for single-axis sortable lists.
  - *Why It Loses Here:* Coupling virtualized 2D swimlane matrices (`Swimlane × Status`) to `@dnd-kit`'s React-context collision detection causes measurable main-thread jank above ~300 mounted cards and complicates unmounted virtualized drop targets.
- **Failure Boundary:** If mobile touch drag usability fails acceptance testing on iOS Safari / Android Chrome despite `@atlaskit/pragmatic-drag-and-drop` touch/action-menu fallbacks, introduce a dedicated touch-drag adapter—do **not** drop keyboard move commands.

### 4.2 List & Column Virtualization

- **Committed Choice:** **`@tanstack/react-virtual`**.
- **Why It Wins:** Headless, ~3 kB gzipped, zero imposed DOM wrappers, supports dynamic row measurement (`measureElement`) for variable-height Kanban cards and Backlog rows, and integrates cleanly with native scroll containers (`overscroll-behavior: contain`) and sticky headers.
- **Steelman: `react-virtuoso`**
  - *Strongest Case:* Batteries-included variable-height measurement, built-in `groupedVirtuoso`, and zero manual CSS positioning boilerplate.
  - *Why It Loses Here:* Opinionated wrapper DOM structure fights concentric border-radius styling, CSS sticky swimlane headers, and `@atlaskit/pragmatic-drag-and-drop` drop-target measurement inside flex/grid columns.
- **Failure Boundary:** Must maintain **60 fps scroll (< 16.6 ms frame time)** on a Backlog of **1,000 User Stories** and a Kanban board with **500 cards across 5 swimlanes × 5 statuses**.

### 4.3 Type-Safe URL Router & Structured Search Filters

- **Committed Choice:** **`@tanstack/react-router`** with **Zod-validated search params** (encoding structured filters, sort order, grouping, and peek drawer state such as `?peek=us-42&swimlane=3&assignee=7`).
- **Why It Wins:**
  - Deep links to any filtered Kanban board, Backlog slice, or open User Story Peek Drawer are first-class, shareable, browser-back-safe, and validated before component render.
  - Full TypeScript inference across route params (`$projectSlug`), search schemas, and `<Link>` builders prevents broken links during refactoring.
  - Zero SSR dependency; runs seamlessly as a static SPA router.
- **Steelman: `React Router v7`**
  - *Strongest Case:* Massive ecosystem familiarity, mature nested routes, and optional framework mode.
  - *Why It Loses Here:* Search params remain untyped `URLSearchParams` strings by default, requiring hand-rolled parsing/serialization boilerplate for structured filter objects and drawer state. Framework mode assumes SSR/Vite server integration misaligned with our pure static SPA contract.
- **Failure Boundary:** Invalid or stale URL search params (e.g., deleted `swimlane` ID or malformed `peek` ref) must gracefully strip to valid defaults via Zod `.catch()` without crashing the route.

### 4.4 Lossless Markdown Description Editor

- **Committed Choice:** **CodeMirror 6 (`@codemirror/lang-markdown` + GFM split/tab preview + clipboard paste/drop attachment upload to `/api/v1/*/attachments` + `#ref` / `@user` autocomplete extensions).**
- **Why It Wins:**
  - **100% lossless round-trip fidelity** with `taiga-back`'s raw `description` Markdown string. Opening and saving a User Story without editing its description leaves every byte, line break, HTML snippet, reference link, and fenced block untouched.
  - Supports instant `#123` Taiga reference and `@username` autocomplete extensions via `@codemirror/autocomplete`.
  - Paste/drop handler uploads binary images via `/api/v1/<entity>/attachments`, respects `conf.json.maxUploadFileSize`, and inserts the canonical Markdown image syntax at the cursor position.
- **Steelman: `Tiptap` (`ProseMirror` + `tiptap-markdown`) WYSIWYG**
  - *Strongest Case:* Familiar Notion/Linear-style inline rich-text editing for non-technical stakeholders.
  - *Why It Loses Here:* Parsing arbitrary legacy Taiga Markdown into a ProseMirror document schema and re-serializing back to Markdown is inherently **lossy**—it mutates whitespace, list markers, table alignment, inline HTML, and custom shortcodes, generating spurious diffs and OCC conflicts on untouched sections of descriptions.
- **Failure Boundary:** **Zero tolerance for silent mutation** of raw `description` Markdown on open → save. Any future WYSIWYG mode may only be introduced as an opt-in viewer/editor behind an explicit lossless-diff verification gate (`serialize(parse(md)) === md`).

---

## Decision 5: UI Primitives & Styling Foundation (`better-ui` Native Compliance)

### Committed Choice
**Radix UI Primitives (including `cmdk` for `Cmd/Ctrl+K` command palette) + Tailwind CSS v4 + `lucide-react` (wrapped with `absoluteStrokeWidth`).**

### Built-In `better-ui` Architecture (Default by Construction)

Every core `better-ui` craft rule is encoded directly in our design tokens and primitive wrappers so feature engineers inherit compliance automatically:

#### 1. Hover Gating & Touch Polish (`@media (hover: hover)`)
Tailwind CSS v4 compiles `hover:*` variants inside `@media (hover: hover)` natively, eliminating sticky hover latches on touchscreens. Base CSS globally suppresses mobile tap flashes:

```css
/* src/styles/base.css */
@import "tailwindcss";

@layer base {
  html {
    -webkit-tap-highlight-color: transparent;
  }

  /* Guarantee numeric columns, counters, story points, and refs align vertically */
  .tabular-nums {
    font-variant-numeric: tabular-nums;
  }
}
```

#### 2. OKLCH Dual-Theme Semantic Tokens & Depth-Only Borders (`forced-colors` Safe)
Light and dark themes are expressed strictly in perceptually uniform **OKLCH**, pairing `--shadow-border` with `border: 1px solid transparent` so Windows High Contrast / `forced-colors: active` preserves crisp structural boundaries:

```css
/* src/styles/tokens.css */
:root,
[data-theme="light"] {
  --surface-canvas: oklch(0.985 0.002 260);
  --surface-card: oklch(1 0 0);
  --surface-popover: oklch(1 0 0);
  --text-primary: oklch(0.205 0.015 260);
  --text-secondary: oklch(0.495 0.015 260);

  /* 3-layer ambient + edge border shadow (light mode) */
  --shadow-border:
    0px 0px 0px 1px oklch(0 0 0 / 0.06),
    0px 1px 2px -1px oklch(0 0 0 / 0.06),
    0px 2px 4px 0px oklch(0 0 0 / 0.04);

  --image-outline-color: oklch(0 0 0 / 0.1);
}

[data-theme="dark"] {
  --surface-canvas: oklch(0.165 0.010 260);
  --surface-card: oklch(0.205 0.012 260);
  --surface-popover: oklch(0.235 0.012 260);
  --text-primary: oklch(0.955 0.005 260);
  --text-secondary: oklch(0.710 0.012 260);

  /* 1-layer crisp translucent rim (dark mode) */
  --shadow-border: 0 0 0 1px oklch(1 0 0 / 0.08);

  --image-outline-color: oklch(1 0 0 / 0.1);
}

.surface-bordered {
  border: 1px solid transparent; /* Forced-colors / high-contrast fallback */
  box-shadow: var(--shadow-border);
}
```

#### 3. CSS `calc()` Concentric Border Radii (`padding <= 24px`)
Nested surfaces derive outer radius mathematically from inner radius + padding so corners stay concentric (`R_outer = R_inner + padding`):

```css
/* src/styles/radii.css */
:root {
  --radius-control: 0.375rem;   /* 6px: buttons, inputs, badges */
  --padding-card-sm: 0.5rem;    /* 8px */
  --padding-card-md: 0.75rem;   /* 12px */
  --padding-card-lg: 1rem;      /* 16px */

  --radius-card-sm: calc(var(--radius-control) + var(--padding-card-sm)); /* 14px */
  --radius-card-md: calc(var(--radius-control) + var(--padding-card-md)); /* 18px */
  --radius-card-lg: calc(var(--radius-control) + var(--padding-card-lg)); /* 22px */
}
```

#### 4. Optical Alignment & Media Outlines
- **`<Button />`:** Automatically subtracts `2px` of inline padding on the icon side when pairing an icon with text (`leadingIcon` → `ps-[calc(var(--btn-px)-2px)]`, `trailingIcon` → `pe-[calc(var(--btn-px)-2px)]`).
- **`<Avatar />` and `<ContentImage />`:** Apply a crisp `1px` inset outline offset by `-1px` using pure black/white alpha tokens:
  ```css
  .media-outline {
    outline: 1px solid var(--image-outline-color);
    outline-offset: -1px;
  }
  ```

#### 5. Scroll Containment & Numeric Stability on Overlays
- **`<Dialog />`, `<Drawer />`, and `<Popover />`:** Built on Radix UI portals with `overscroll-behavior: contain` on every scrollable body region to eliminate background scroll chaining.
- Story point pills, ref numbers (`#42`), pagination counts, sprint timers, and Kanban column counts enforce `tabular-nums` (`font-variant-numeric: tabular-nums`).

#### 6. Unified `<Icon />` Wrapper (`lucide-react` + `absoluteStrokeWidth`)
All UI icons pass through a single `<Icon />` component enforcing:
1. Single icon family (`lucide-react`).
2. `currentColor` inheritance (zero hardcoded hex `fill`/`stroke`).
3. **Adjacent font-weight stroke matching** using `absoluteStrokeWidth`:
   - Text weight `400` → `strokeWidth={1.5}`
   - Text weight `500`–`600` → `strokeWidth={2}`
   - Text weight `700` → `strokeWidth={2.5}`
4. Outline default vs filled active state toggle when representing toggled states (e.g. Watch / Bookmark).
5. `rtl:-scale-x-100` applied **only** to directional icons (`directional={true}`, e.g. arrows/chevrons/reply), never to symmetric or semantic icons (checkmarks, clocks, logos).

### Steelman Stress Test: React Aria Components + Vanilla Extract / CSS Modules

| Dimension | Strongest Case for React Aria + Vanilla Extract | Why Radix UI + Tailwind v4 Wins Here |
|---|---|---|
| **Accessibility Completeness** | React Aria provides industry-leading WAI-ARIA behavior, internationalization, and press/focus-ring normalization out of the box. | Radix UI delivers equivalent keyboard/ARIA compliance for our required overlays (`Dialog`, `Popover`, `DropdownMenu`, `Tooltip`, `Tabs`, `Select`) plus native integration with `cmdk` for the `Cmd/Ctrl+K` palette, with lower API ceremony. |
| **Zero-Runtime Type-Safe CSS** | Vanilla Extract compiles strict TypeScript styles to static CSS with zero utility class strings. | Tailwind CSS v4 (Oxide engine) compiles CSS-first `@theme` OKLCH tokens and `@media (hover: hover)` natively with instant HMR, compact production CSS, and far faster onboarding for open-source contributors. |

### Exact Failure Boundary Conditions
- **Trigger to Revisit:** A critical accessibility defect is discovered in a Radix primitive that upstream refuses to fix, or a complex ARIA widget (e.g., accessible hierarchical TreeGrid) is required with no Radix equivalent.
- **Immediate Hard Failure Condition:** Any unwrapped `:hover` rule mutating interactive UI without `@media (hover: hover)`, any scrollable modal/drawer missing `overscroll-behavior: contain`, any icon bypassing `<Icon />` with hardcoded hex colors, or any `box-shadow` border lacking `border: 1px solid transparent` under `forced-colors`.

---

## Summary Matrix: Committed Choice vs Steelman vs Exact Failure Boundary Conditions

| Layer | Committed Choice | Steelman Alternative | Exact Failure Boundary Condition |
|---|---|---|---|
| **1. Deployment & Runtime** | Vite 6 + React 19 + TS 5.8 static SPA in rootless `nginx:alpine` (< 25 MB) + dual-mode `/conf.json` bind-mount / `TAIGA_*` `envsubst` + `try_files =404` + pre-render Zod validation | Next.js App Router (Standalone Node SSR & `output: 'export'`) | Fails if image > **25 MB**, `/conf.json` falls back to `text/html`, or any env URL is baked at build time. Revisit only if SEO SSR or `HttpOnly` cookie BFF becomes mandatory. |
| **2. API Contract & Transport** | `ky` + `zod` boundary schemas + `x-paginated*` header parser + guarded `x-disable-pagination` (`<= 1,500`) + single-flight `401` JWT refresh mutex + HTTP `400` (`body.version`) OCC 3-way diff rebase | `openapi-fetch` + generated client / `axios` | Fails if any API boundary skips Zod, concurrent `401` triggers `> 1` refresh call, or unpaginated fetch bypasses the **1,500-item** guard. Revisit codegen only when official OpenAPI 3.1 ships. |
| **3. Server State & Realtime** | TanStack Query v5 + state-machine `TaigaEventsClient` (`crypto.randomUUID()` `sessionId`, `conf.json` heartbeat, jittered reconnect, ref-counted `routing_key`, echo drop, `version` HWM, drag deferral) | Redux Toolkit (`RTK Query`) / Local-First (`RxDB`, `ElectricSQL`) | Fails if unmounted routes leak WebSocket subscriptions, self-echo causes refetches, or live events jump cards mid-drag. Revisit local-first only with backend cursor/CRDT sync endpoints. |
| **4.1 2D Kanban DnD** | `@atlaskit/pragmatic-drag-and-drop` + accessible keyboard move commands | `@dnd-kit/core` | Fails if cross-swimlane drops jank below **60 fps** with **500 cards** or keyboard move paths regress. Add touch-drag adapter if mobile Safari/Chrome DnD fails QA. |
| **4.2 Virtualization** | `@tanstack/react-virtual` | `react-virtuoso` | Fails if scrolling drops below **60 fps (< 16.6 ms/frame)** at **1,000 Backlog rows** or **500 Kanban cards (5×5 matrix)**. |
| **4.3 URL Router & Filters** | `@tanstack/react-router` (Zod-typed search params & `?peek=us-42`) | `React Router v7` | Fails if malformed/stale query params crash a route instead of recovering via Zod `.catch()` defaults. |
| **4.4 Markdown Editor** | CodeMirror 6 (`@codemirror/lang-markdown` + GFM preview + paste attachment upload + `#ref`/`@user` autocomplete) | `Tiptap` (`ProseMirror` + `tiptap-markdown`) | **Zero tolerance** for silent mutation of raw `description` Markdown on open → save (`serialize(parse(md)) !== md`). |
| **5. UI Primitives & Styling** | Radix UI (`cmdk`) + Tailwind CSS v4 (`@media (hover: hover)`, OKLCH, `--shadow-border` + `border: 1px solid transparent`, `calc()` concentric radii, `overscroll-behavior: contain`) + `lucide-react` (`<Icon />` with `absoluteStrokeWidth`) | React Aria Components + Vanilla Extract / CSS Modules | Fails on unwrapped `:hover`, missing `overscroll-behavior: contain`, hardcoded icon colors, or missing `forced-colors` border fallback. |

---

## Consequences

### Positive
- **True Drop-In Replacement:** Identical Docker volume mount (`/usr/share/nginx/html/conf.json:ro`) and optional `TAIGA_*` envsubst startup make upgrading from upstream `taiga-front` a one-line image tag swap.
- **Resilient Against Taiga 6 Quirks:** Response-header pagination, `x-disable-pagination` thresholds, HTTP `400` `version` OCC 3-way diffing, and `taiga-events` echo suppression are first-class primitives rather than ad-hoc page patches.
- **High-Craft Default UX:** Every card, button, overlay, avatar, and icon inherits `better-ui` compliance from tokens and primitive wrappers automatically.

### Negative / Trade-Offs
- **Manual DTO Maintenance:** Without an authoritative upstream OpenAPI spec, Zod schemas must be maintained cleanly against Taiga 6 documentation and live integration fixtures.
- **No Built-In WYSIWYG Mode at Launch:** Non-technical users edit raw Markdown with live GFM preview in CodeMirror 6, trading rich-text comfort for guaranteed zero-loss round-trips on existing Taiga 6 descriptions.
- **Strict Boot Sequence:** Waiting for `/conf.json` adds one tiny local HTTP round-trip (~1–5 ms same-origin) prior to mounting the React tree; mitigated by `Cache-Control: no-store` on a ~500-byte payload served directly by Nginx.

---

## Verification Checklist (Phase 0 Exit Gate)
- [ ] Built Docker image runs rootless on `nginx:alpine`, stays **< 25 MB**, and boots successfully in both bind-mount mode and `TAIGA_*` `envsubst` mode.
- [ ] Deleting `/conf.json` causes Nginx to return HTTP **`404`** (not `200 text/html`), triggering the bootloader diagnostic screen.
- [ ] Concurrent `401` test suite proves exactly **1** `POST /api/v1/auth/refresh` request fires across N parallel failing queries.
- [ ] HTTP `400` `body.version` OCC test suite verifies both silent disjoint-field rebase and interactive same-field conflict modal throw.
- [ ] `TaigaEventsClient` unit tests verify ref-counted `subscribe`/`unsubscribe` transitions, `sessionId` echo suppression, `version` high-water-mark drop, and drag-in-flight invalidation deferral.
- [ ] Automated CI check confirms CodeMirror 6 lossless open/save round-trip and `better-ui` token invariants (`--shadow-border`, `forced-colors`, concentric radii, `overscroll-behavior: contain`, `<Icon />` stroke mapping).
