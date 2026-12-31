# 文档索引 (Documentation Index)

欢迎来到 `another-taiga-front` 的文档中心。本仓库目前处于 **Phase 0：治理基线与架构决策（Governance & Architecture Bootstrap）** 阶段，尚未引入业务源码。

## 推荐阅读顺序

1. [`README.md`](../README.md) — 项目定位、三方消歧（Taiga 6 vs Tenzu vs Taiga UI）、容器 Drop-in 契约与 MVP 范围概览
2. [`governance/clean-room-policy.md`](governance/clean-room-policy.md) — Clean-room 洁净室重写边界与许可证合规红线
3. [`audits/project-will-will-win-ui-audit.md`](audits/project-will-will-win-ui-audit.md) — 真实 Taiga 6 实例的 `better-ui` 实测 DOM/CSSOM 审计
4. [`architecture/taiga-front-defect-analysis-and-roadmap.md`](architecture/taiga-front-defect-analysis-and-roadmap.md) — 上游前后端缺陷拆解、3 个月 Pre-Mortem 与分阶段路线图
5. [`adr/0001-tech-stack-and-architecture.md`](adr/0001-tech-stack-and-architecture.md) — 5 大分层技术选型、Steelman 对抗与失效边界
6. [`design/DESIGN.md`](design/DESIGN.md) — 追平 Linear + 超越 Linear/Plane 的空间栅格、三层双密度令牌、零延迟动效与波次 UI 技能路由宪章

---

## 目录结构

### `docs/governance/` — 治理与合规

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`clean-room-policy.md`](governance/clean-room-policy.md) | 定义相对上游 `kaleidos-ventures/taiga-front`（`MPL-2.0`；v5 曾为 `AGPL-3.0`）的允许接口与严禁资产清单，以及污染处置流程。 | Active |

### `docs/audits/` — 实测审计报告

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`project-will-will-win-ui-audit.md`](audits/project-will-will-win-ui-audit.md) | 对自托管 Taiga 6 实例（`https://project.will-will.win/`）多个已登录核心视图与弹层进行的 `better-ui` 精确值 DOM/CSSOM 审计。 | Phase 0 Baseline |

### `docs/architecture/` — 架构分析与路线图

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`taiga-front-defect-analysis-and-roadmap.md`](architecture/taiga-front-defect-analysis-and-roadmap.md) | 宏/微观缺陷分析（含 `HTTP 400 version` OCC 纠正与实测审计引用）、Pre-Mortem 三大陷阱与 Phase 1 MVP 范围矩阵。 | Phase 0 Baseline |

### `docs/adr/` — 架构决策记录 (ADR)

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`0001-tech-stack-and-architecture.md`](adr/0001-tech-stack-and-architecture.md) | 敲定部署拓扑（`nginx:alpine` + `/conf.json`）、传输层（`ky` + `zod`）、状态/实时同步（TanStack Query v5 + `TaigaEventsClient`）、交互引擎与 `better-ui` 设计基础。 | Proposed / Phase 0 |

### `docs/design/` — 空间布局与交互设计宪章

| 文档 | 摘要 | 状态 |
| :--- | :--- | :--- |
| [`DESIGN.md`](design/DESIGN.md) | 定义 `100dvh` 紧凑工作台、`[` 折叠侧栏、`44px` 顶栏、双密度 OKLCH 令牌、精确动效参数、4 项超越布局规格与波次 UI 技能路由门禁。 | Active |

---

## 仓库根目录文档

| 文档 | 用途 |
| :--- | :--- |
| [`LICENSE`](../LICENSE) | 标准 MIT 开源许可证 |
| [`README.md`](../README.md) | 项目首页与核心契约总览 |
| [`CONTRIBUTING.md`](../CONTRIBUTING.md) | Clean-room 准则、ADR-first 流程与 `better-ui` 精确值工艺门禁 |
| [`.github/PULL_REQUEST_TEMPLATE.md`](../.github/PULL_REQUEST_TEMPLATE.md) | PR 合规声明与 `better-ui` 检查清单 |
