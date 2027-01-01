# 文档索引 (Documentation Index)

欢迎来到 `another-taiga-front` 的文档中心。本仓库当前版本为 **`v0.2.0`**，已完成治理基线、架构决策、全量生产路由与核心模块接入、rootless Docker 容器、GHCR 发布流水线与 Playwright Chromium E2E 验收体系。

## 推荐阅读顺序

1. [`README.md`](../README.md) — 项目定位、`taiga-docker` 一行替换指南、同源反代配置与本地验证命令
2. [`governance/clean-room-policy.md`](governance/clean-room-policy.md) — Clean-room 洁净室重写边界与许可证合规红线
3. [`adr/0001-tech-stack-and-architecture.md`](adr/0001-tech-stack-and-architecture.md) — 5 大分层技术选型、Steelman 对抗与失效边界
4. [`design/DESIGN.md`](design/DESIGN.md) — 追平 Linear + 超越 Linear/Plane 的空间栅格、三层双密度 OKLCH 令牌、零延迟动效与 `better-interface` 七维审查门禁
5. [`audits/project-will-will-win-ui-audit.md`](audits/project-will-will-win-ui-audit.md) — 真实 Taiga 6 实例的 `better-ui` 实测 DOM/CSSOM 审计
6. [`architecture/taiga-front-defect-analysis-and-roadmap.md`](architecture/taiga-front-defect-analysis-and-roadmap.md) — 上游前后端缺陷拆解、3 个月 Pre-Mortem 与分阶段路线图

---

## 目录结构

### `docs/design/` — 空间布局与交互设计宪章

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`DESIGN.md`](design/DESIGN.md) | 定义 `100dvh` 紧凑工作台、`[` 折叠侧栏、`44px` 顶栏、双密度 OKLCH 令牌、精确动效参数、4 项超越布局规格与波次 UI 技能路由门禁。 | Active (`v0.1.0`) |

### `docs/adr/` — 架构决策记录 (ADR)

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`0001-tech-stack-and-architecture.md`](adr/0001-tech-stack-and-architecture.md) | 敲定部署拓扑（`nginx:alpine` + `/conf.json`）、传输层（`ky` + `zod`）、状态/实时同步（TanStack Query v5 + `TaigaEventsClient`）、交互引擎与 `better-ui` 设计基础。 | Accepted (`v0.1.0`) |

### `docs/governance/` — 治理与合规

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`clean-room-policy.md`](governance/clean-room-policy.md) | 定义相对上游 `kaleidos-ventures/taiga-front`（`MPL-2.0`；v5 曾为 `AGPL-3.0`）的允许接口与严禁资产清单，以及污染处置流程。 | Active |

### `docs/audits/` — 实测审计报告

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`project-will-will-win-ui-audit.md`](audits/project-will-will-win-ui-audit.md) | 对自托管 Taiga 6 实例（`https://project.will-will.win/`）多个已登录核心视图与弹层进行的 `better-ui` 精确值 DOM/CSSOM 审计。 | Baseline |

### `docs/architecture/` — 架构分析与路线图

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`taiga-front-defect-analysis-and-roadmap.md`](architecture/taiga-front-defect-analysis-and-roadmap.md) | 宏/微观缺陷分析（含 `HTTP 400 version` OCC 纠正与实测审计引用）、Pre-Mortem 三大陷阱与 Phase 1 MVP 范围矩阵。 | Baseline |

---

## E2E 与验收脚本索引

| 路径 | 用途 |
| :--- | :--- |
| [`playwright.config.ts`](../playwright.config.ts) | Playwright Chromium 配置与 `e2e/harness/` Vite 服务管理 |
| [`e2e/container-shell.spec.ts`](../e2e/container-shell.spec.ts) | 真实 rootless `nginx:alpine` 容器双模式、`404` 诊断屏、`100dvh` 壳层、Peek Dock 与 RTL 校验 |
| [`e2e/api-occ.spec.ts`](../e2e/api-occ.spec.ts) | 并发 `401` 单飞刷新、`HTTP 400` OCC 异字段变基与同字段 Diff 裁决 |
| [`e2e/kanban-backlog.spec.ts`](../e2e/kanban-backlog.spec.ts) | 2D Sticky 看板、`36px` 热力条、单键瞬改与双栏 Backlog 角色容量水位条 |
| [`e2e/editor-realtime.spec.ts`](../e2e/editor-realtime.spec.ts) | CodeMirror 6 字节零篡改往返与 `taiga-events` WebSocket 自回显丢弃 / 拖拽缓冲 |
| [`e2e/better-interface.spec.ts`](../e2e/better-interface.spec.ts) | `better-interface` 七维计算样式断言（主题瞬切、`forced-colors`、`prefers-reduced-motion`、`320px`、RTL） |
| [`scripts/verify-container.sh`](../scripts/verify-container.sh) | Docker 镜像 UID `101`、双模式配置、`404` 与缓存头契约校验 |
| [`scripts/verify-clean-room-and-craft.mjs`](../scripts/verify-clean-room-and-craft.mjs) | 依赖许可证与 `DESIGN.md` 静态工艺门禁 |

---

## 仓库根目录文档

| 文档 | 用途 |
| :--- | :--- |
| [`LICENSE`](../LICENSE) | 标准 MIT 开源许可证 |
| [`README.md`](../README.md) | 项目首页、部署替换指南与反向代理建议 |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md) | Clean-room 准则、ADR-first 流程与 `better-ui` 精确值工艺门禁 |
| [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md) | PR 合规声明、`better-ui` 检查清单与验收证据要求 |
