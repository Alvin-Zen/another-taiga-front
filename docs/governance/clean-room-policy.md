# Clean-Room Policy & Legal Boundary (洁净室重写规范)

> Status: **Active (Phase 0 Governance Baseline)**  
> License of `another-taiga-front`: **MIT** (see [`LICENSE`](../../LICENSE))  
> Scope: Specification-only clean-room frontend replacement for **Taiga 6**.

## 1. 目标与项目消歧 (Target & Disambiguation)

本仓库（`another-taiga-front`）是面向存量 **Taiga 6** 后端栈的零侵入、容器镜像级 Drop-in 现代前端替代方案。为避免命名与协议混淆，贡献者必须严格区分以下三个完全不同的项目：

| 项目 | 定位 | 关系说明 |
| :--- | :--- | :--- |
| **Taiga 6 (`taiga-back` `/api/v1/` + `taiga-events`)** | 经典自托管开源项目管理平台（后端 DRF API + RabbitMQ/WebSocket 事件服务） | **✅ 本项目的唯一目标后端** |
| **Tenzu (`taiga-next`)** | Kaleidos 新一代重写产品，采用不同的架构与后端协议 | **❌ 非目标**（不兼容其协议与数据模型） |
| **Taiga UI (`taiga-family/taiga-ui`)** | 原 Tinkoff 开源的 Angular 组件库 | **❌ 非目标**（名称巧合，毫无技术关联） |

## 2. 上游许可证背景 (Upstream License Context)

上游经典前端仓库 [`kaleidos-ventures/taiga-front`](https://github.com/kaleidos-ventures/taiga-front) 当前采用 **`MPL-2.0`** 许可证（历史版本 v5 曾采用 **`AGPL-3.0`**）。

为确保 `another-taiga-front` 能够以纯粹、无传染性、边界清晰的 **MIT License** 独立发布与演进，本项目采用严格的 **Clean-Room（洁净室）规格驱动重写** 策略：我们仅依据公开的互操作协议接口与黑盒行为观测进行设计与编码，绝不复制、改编或逐行翻译任何上游 `taiga-front` 的受版权保护源码或视觉资产。

## 3. 允许使用的公开互操作接口 (Allowed Public Interoperability Interfaces)

实现与测试仅允许依赖以下公开、事实标准的互操作协议与黑盒观测结果：

1. **运行时配置契约 (`/conf.json`)**
   - 公开的配置键名、类型与语义（如 `api`、`eventsUrl`、`eventsMaxMissedHeartbeats`、`eventsHeartbeatIntervalTime`、`eventsReconnectTryInterval`、`defaultLanguage`、`publicRegisterEnabled`、`maxUploadFileSize`、认证/插件开关等）。
   - `taiga-docker` 的挂载路径契约（`/usr/share/nginx/html/conf.json`）与 `TAIGA_*` 环境变量渲染接口。
2. **REST API 契约 (`/api/v1/*`)**
   - 公开的 HTTP 路由路径、请求方法、JSON 请求/响应字段名、查询参数与错误码语义（如 `OCC` 版本冲突返回 `HTTP 400 Bad Request` 及 `version` 字段错误、`POST /api/v1/auth/refresh` Token 续期等）。
   - 基于公开运行实例（如 `taiga-back`）的真实 HTTP 交互抓包与契约测试。
3. **分页与传输层 HTTP 响应/请求头**
   - `x-paginated`、`x-paginated-by`、`x-pagination-count`、`x-pagination-current`、`x-pagination-next`、`x-pagination-prev`
   - `x-disable-pagination`
   - 标准 CORS 暴露头语义（`Access-Control-Expose-Headers`）与认证头（`Authorization: Bearer <token>`）。
4. **实时事件协议 (`taiga-events` WebSocket JSON 帧)**
   - 公开的 JSON 指令与字段结构（如 `cmd: "auth"`、`ping`/`pong` 心跳、`subscribe`/`unsubscribe`、`routing_key` 格式 `changes.project.<id>.<entity>`、`session_id` 与变更载荷）。
5. **黑盒 UI 与工作流观测 (Black-Box UI Observation)**
   - 通过浏览器正常访问运行中的 Taiga 6 实例，观察功能行为、路由结构（如 `/project/:slug/kanban`、`/project/:slug/backlog`、`/project/:slug/us/:ref`）、交互状态与渲染后的计算样式缺陷。
   - **禁止** 以复制目的读取或反编译前端构建产物（JS bundle / CSS 源码 / 模板）。

## 4. 严格禁止的上游受版权保护资产 (Strictly Prohibited Upstream Assets)

以下上游 `kaleidos-ventures/taiga-front` 资产**严禁**以任何形式进入本仓库（包括复制粘贴、改写翻译、AI 转译、截图抠图或内联 base64）：

- **前端源代码与模板**：任何 CoffeeScript (`.coffee`)、JavaScript (`.js`)、TypeScript 改写件或 AngularJS HTML 模板 (`.jade` / `.html`)。
- **样式表与视觉主题**：任何 SCSS 源码、编译后的 `theme-taiga.css`、颜色变量定义表或直接抄录的选择器规则块。
- **图标、SVG 与静态图像**：任何 SVG sprite、icon font、品牌 Logo、插画、空状态图片或字体文件（本项目统一使用独立开源图标库如 `lucide-react` 与自研/合规资源）。
- **国际化翻译资源**：任何上游 `locale-*.json` 语言包或成段复制的文案字符串。所有 UI 文案（中/英等）必须独立编写。

## 5. 贡献者执行纪律 (Contributor Hygiene Rules)

1. **规格先行（Spec-First）**：若发现 `taiga-back` 协议细节（例如某接口的字段差异或错误结构），先将其以文字/JSON Schema 形式记录在文档或契约测试中，再据此编写独立实现。
2. **禁止代码污染（No Porting / No Translation）**：不得打开上游 `taiga-front` 的实现文件进行“边看边写”或让 LLM 将上游 CoffeeScript/SCSS/HTML 翻译为 React/TypeScript/Tailwind。
3. **第三方依赖合规**：新增 npm 依赖须为 MIT / Apache-2.0 / BSD / ISC 等宽松许可证；严禁引入 `GPL` / `AGPL` 传染性依赖或未经授权的商业资产。
4. **PR 强制声明**：所有 PR 必须勾选 [`.github/PULL_REQUEST_TEMPLATE.md`](../../.github/PULL_REQUEST_TEMPLATE.md) 中的 Clean-Room 合规声明。

## 6. 污染发现与处置流程 (Taint Incident Remediation)

若在代码评审或审计中发现疑似来自上游 `taiga-front` 的受版权保护内容：

1. 立即暂停合并该 PR 或标记对应提交为待处置状态。
2. 在 Issue / PR 中仅描述污染位置与受影响文件，**不要**在评论中继续传播上游代码片段。
3. 通过独立重新实现或移除对应资产完成清理；必要时由维护者重写受影响的 Git 历史并记录审计结论。

---

相关文档：[`docs/README.md`](../README.md) · [`CONTRIBUTING.md`](../../CONTRIBUTING.md) · [`ADR-0001`](../adr/0001-tech-stack-and-architecture.md)
