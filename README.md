# another-taiga-front

> 面向存量 **Taiga 6**（`taiga-back` `/api/v1/` + `taiga-events`）的**零后端侵入、容器镜像级 Drop-in** 现代前端替代方案。  
> A clean-room, MIT-licensed, drop-in modern frontend replacement for **Taiga 6** with zero backend modifications required.

> **当前阶段：Phase 0 — 治理基线与架构决策（Governance & Architecture Bootstrap）**  
> 本仓库目前已完成开源治理规范、真实实例 `better-ui` 审计、上游缺陷分析与 `ADR-0001` 技术选型；**尚未包含 `package.json`、`src/` 或任何业务代码**。

---

## 1. 项目定位与三方消歧 (Positioning & Disambiguation)

为了避免与同名或衍生项目混淆，请先确认你的目标栈：

| 项目 | 是什么 | 与本项目的关系 |
| :--- | :--- | :--- |
| **Taiga 6 (`taiga-back` + `taiga-events`)** | 经典自托管开源敏捷项目管理平台（DRF `/api/v1/` + WebSocket `/events`） | **✅ 唯一支持的目标后端** |
| **Tenzu (`taiga-next`)** | Kaleidos 新一代重写产品，采用独立的新架构与 API | **❌ 非目标** |
| **Taiga UI (`taiga-family/taiga-ui`)** | 原 Tinkoff 开源的 Angular UI 组件库 | **❌ 非目标**（仅名称重合） |

**核心价值主张**：不改动一行 `taiga-back` 代码、不迁库、不破坏既有 `taiga-docker` 拓扑，仅替换前端容器镜像即可获得现代化的线性/键盘优先交互体验、高密度虚拟化 2D 看板、URL 同步 Peek Drawer 与原生 OKLCH 双主题设计系统。

---

## 2. 零后端侵入 Drop-in 容器契约 (Container Contract)

本项目严格兼容现有 `taiga-docker` 与反向代理部署契约：

| 契约维度 | 行为要求 |
| :--- | :--- |
| **静态 SPA + 无重建配置** | 纯静态构建产物托管于 rootless `nginx:alpine`；前端运行时**无构建期环境变量写死**。 |
| **`/conf.json` 直接挂载** | 支持直接只读挂载 `./conf.json:/usr/share/nginx/html/conf.json:ro`，启动时 `fetch('/conf.json', { cache: 'no-store' })` 并经运行时 Schema 校验后再初始化应用。 |
| **`TAIGA_*` `envsubst` 兼容** | 当未挂载静态 `conf.json` 时，容器启动入口脚本通过 `envsubst` 从 `TAIGA_*` 环境变量动态渲染配置，无需重新构建镜像；Nginx 强制 `location = /conf.json` 返回 `=404` 而非 SPA `index.html` 回退。 |
| **后端 API 与实时事件** | 复用既有反向代理路径：`/api/v1/` 指向 `taiga-back`，`/events` 指向 `taiga-events`（WebSocket）。 |

详细部署架构与取舍论证见 [`docs/adr/0001-tech-stack-and-architecture.md`](docs/adr/0001-tech-stack-and-architecture.md)。

---

## 3. 路线图边界：MVP 垂直切片 vs 显式非目标 (Scope & Non-Goals)

### Phase 0 & Phase 1：Must-Have 垂直切片

- **Phase 0（架构契约与设计基座）**
  - Clean-room 治理规范、PR 门禁与 `ADR-0001` 架构决策
  - `/conf.json` 零重建加载契约、`taiga-back` `/api/v1/` 传输层（分页头、JWT 单飞刷新、`HTTP 400 version` OCC 冲突处理）
  - OKLCH 语义令牌与 `better-ui` 原生合规基础组件
- **Phase 1（核心 MVP 垂直切片）**
  - **2D Kanban 看板（`Swimlane × Status`）**：高密度虚拟化渲染、乐观拖拽与批量排序防抖合并
  - **Backlog & Sprints**：待办列表、冲刺规划与批量重排
  - **Epics 基础视图** 与 **URL 同步 Peek Drawer**（如 `?peek=us-42`，保留看板滚动位置与筛选状态）
  - **可分享的 URL 筛选参数** 与核心键盘流

### 显式非目标（Explicit Non-Goals / Deferred）

为防止陷入全功能复刻泥潭，以下模块在 Phase 1 **明确不做**，并通过 **`"Open in Legacy Taiga"` 深链逃生门** 无缝回跳至原版 Taiga 6 界面：

- Admin 权限矩阵、角色管理、Webhook 管理、项目导入/导出器（Importers）
- Wiki 模块
- Issues 模块
- Jitsi 视频会议房间（Videoconference）

> 完整缺陷拆解、3 个月 Pre-Mortem 风险剖析与分阶段范围矩阵见 [`docs/architecture/taiga-front-defect-analysis-and-roadmap.md`](docs/architecture/taiga-front-defect-analysis-and-roadmap.md)。

---

## 4. 洁净室重写与开源协议 (Clean-Room & License)

- 本项目遵循严格的 **Clean-Room（洁净室）规格驱动重写策略**：仅依赖公开的 `/conf.json`、`/api/v1/*`、`taiga-events` 协议与黑盒 UI 行为观测，**零复制/零翻译**上游 `kaleidos-ventures/taiga-front`（`MPL-2.0`；v5 曾为 `AGPL-3.0`）的源码、模板、SCSS、SVG/字体资产或 `locale-*.json` 字符串。
- 本项目以 **[MIT License](LICENSE)** 开源发布。

贡献前请务必阅读 [`docs/governance/clean-room-policy.md`](docs/governance/clean-room-policy.md) 与 [`CONTRIBUTING.md`](CONTRIBUTING.md)。

---

## 5. 文档导航 (Documentation Index)

| 分类 | 文档 | 说明 |
| :--- | :--- | :--- |
| **总索引** | [`docs/README.md`](docs/README.md) | 全部治理、审计、架构与 ADR 文档的结构化入口 |
| **治理与合规** | [`docs/governance/clean-room-policy.md`](docs/governance/clean-room-policy.md) | Clean-room 协议边界、禁止资产清单与污染处置流程 |
| **真实实例审计** | [`docs/audits/project-will-will-win-ui-audit.md`](docs/audits/project-will-will-win-ui-audit.md) | 自托管 Taiga 6 实例的 `better-ui` 实测 DOM/CSSOM 审计报告 |
| **缺陷与路线图** | [`docs/architecture/taiga-front-defect-analysis-and-roadmap.md`](docs/architecture/taiga-front-defect-analysis-and-roadmap.md) | 上游前后端宏/微观缺陷拆解、Pre-Mortem 与分阶段范围矩阵 |
| **架构决策** | [`docs/adr/0001-tech-stack-and-architecture.md`](docs/adr/0001-tech-stack-and-architecture.md) | 5 大核心分层技术选型、Steelman 对抗测试与失效边界 |

---

## 6. 参与贡献 (Contributing)

欢迎提交文档修订、协议契约补充与后续阶段实现。请先阅读 [`CONTRIBUTING.md`](CONTRIBUTING.md)，并在提交 PR 时完整填写 [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md)。
