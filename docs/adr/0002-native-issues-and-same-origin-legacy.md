# ADR-0002: Native Issues Workbench & Same-Origin `/legacy` Escape Door

- **Status:** Accepted
- **Date:** 2027-01-01
- **Context:** Extends [ADR-0001](0001-tech-stack-and-architecture.md) for Phase 2 scope boundaries.
- **License & Clean-Room Boundary:** MIT License; clean-room implementation targeting public Taiga 6 `/api/v1/issues`, `/api/v1/history/issue/<id>`, `/api/v1/projects/by_slug`, and `taiga-events` (`changes.project.<id>.issues`).

---

## Context

Phase 1 delivered the core agile workbench (`Kanban`, `Backlog`, `Epics`, `Story Detail`, `Peek Dock`, `Command Palette`) and deferred `Issues`, `Wiki`, and `Admin` to the Legacy Taiga escape door (`LegacyRouteCard`).

In production self-hosted deployments:
- **Admin** (permissions matrix, member management, workflow/swimlane configuration) is low-frequency and schema-heavy.
- **Wiki** is optional documentation with lower daily churn than issue tracking.
- **Issues** is high-frequency day-to-day triage that shares nearly all interaction primitives with User Stories (list rows, inline filters, Peek Dock, CodeMirror 6 lossless Markdown, comments, and HTTP `400 version` 3-way OCC).

## Decision

1. **Native `Issues` Module (Phase 2):**
   - Implement native routes `/project/:slug/issues` and `/project/:slug/issue/:ref`, plus Push-Aside Peek Dock support via `?peek=issue-<ref>`.
   - Extend project metadata schemas (`issue_statuses`, `issue_types`, `priorities`, `severities` and their `default_*` IDs) using nullable/optional array normalization matching Taiga 6 live payloads.
   - Add `IssueSchema` and a dedicated clean-room feature module at `src/features/issues/` reusing `MarkdownEditor`, `MarkdownProse`, `PeekDock`, `OccConflictDialog`, and OKLCH `better-ui` primitives.
   - Extend `taiga-events` protocol routing keys to include `issues` (`changes.project.<id>.issues`).
   - Promote `Issues` from the `legacy` navigation group into the primary `workspace` navigation group in `AppShell`.

2. **Keep `Admin` & `Wiki` on Same-Origin `/legacy` Escape Door:**
   - Retain `LegacyRouteCard` for `/project/:slug/admin/*` and `/project/:slug/wiki/*`.
   - Deploy upstream `taigaio/taiga-front` as a same-origin sidecar behind `/legacy/` (`TAIGA_SUBPATH=/legacy`, `TAIGA_LEGACY_URL="${TAIGA_SCHEME}://${TAIGA_DOMAIN}/legacy"`).
   - Same-origin hosting shares `localStorage` auth tokens so operators jump from `another-taiga-front` to Legacy Admin/Wiki without re-authenticating.
   - Gateway Nginx handles two upstream subpath quirks:
     - `absolute_redirect off;` + 302 `/legacy/project/<slug>/admin` → `/legacy/project/<slug>/admin/project-profile/details`.
     - Proxying `/v-<timestamp>/` to `taiga-front-legacy` so upstream `moment-locales` scripts load cleanly.

## Consequences

- Teams gain high-density, keyboard-friendly, realtime **Issues** triage without leaving `another-taiga-front`.
- **Admin** and **Wiki** remain 100% functional via same-origin `/legacy` with zero re-login and zero duplicate maintenance cost.
- `Issues` obeys the same `better-ui` exact-value craft checks, dual-density (`compact` / `comfortable`), RTL logical properties, and `zh-Hans` / `en` localization standards as Phase 1 views.
