# Contributing to `another-taiga-front`

感谢你关注并参与 `another-taiga-front` 的建设！在提交 Issue 或 Pull Request 之前，请务必阅读并遵守以下工程与合规准则。

## 1. Clean-Room 合规规则（强制门禁）

本项目采用严格的 **Clean-Room（洁净室）规格驱动重写** 政策，以 **MIT License** 独立发布。完整规则见 [`docs/governance/clean-room-policy.md`](docs/governance/clean-room-policy.md)。

- **只依赖公开契约**：`/conf.json`、`/api/v1/*` REST 接口、`x-paginated*` / `x-disable-pagination` 头、`taiga-events` WebSocket JSON 帧与黑盒 UI 观测。
- **零上游资产污染**：严禁复制、改写或让 AI 翻译上游 `kaleidos-ventures/taiga-front` 的 CoffeeScript/JS/HTML 模板、`theme-taiga.css` / SCSS、SVG sprites、字体、插画或 `locale-*.json` 字符串。
- **许可证检查**：新增依赖须使用宽松许可证（MIT / Apache-2.0 / BSD / ISC），不得引入 GPL / AGPL 传染性包。
- **PR 声明**：每个 PR 必须在描述中勾选 [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) 的 Clean-Room 合规声明。

## 2. ADR 与设计宪章优先流程 (ADR-First & Charter-First)

涉及以下任意层面的重大变更，**必须先新增或更新对应 ADR 文档**（位于 `docs/adr/`）或设计宪章（[`docs/design/DESIGN.md`](docs/design/DESIGN.md)），并在评审通过后再编写业务实现：

- 部署拓扑、镜像结构或 `/conf.json` 运行时加载契约
- `/api/v1/` 传输层、认证刷新策略或 OCC 冲突处理语义
- 服务端状态缓存与 `taiga-events` WebSocket 状态机模型
- 核心交互引擎（拖拽、虚拟化、路由、编辑器）
- 设计系统基础库、双密度/双主题令牌、动效参数表或 4 项超越布局规格

当前基准架构决策见 [`docs/adr/0001-tech-stack-and-architecture.md`](docs/adr/0001-tech-stack-and-architecture.md)，空间布局与交互宪章见 [`docs/design/DESIGN.md`](docs/design/DESIGN.md)。

## 3. 设计宪章、`better-ui` 工艺与 UI 技能路由门禁 (Design & Craft Gate)

**所有 UI 实现与自动化 PR 评审在动手前必须先读取 [`docs/design/DESIGN.md`](docs/design/DESIGN.md)。** 所有进入本仓库的 UI 组件与样式变更，均须通过以下精确值工艺与空间/动效门禁（实测背景见 [`docs/audits/project-will-will-win-ui-audit.md`](docs/audits/project-will-will-win-ui-audit.md)）：

### 3.1 `DESIGN.md` 空间与零延迟动效硬门禁

| 检查维度 | 精确门禁要求 |
| :--- | :--- |
| **`100dvh` 壳层与防溢出** | 根工作台 `height: 100dvh; width: 100%; overflow: hidden`（**严禁 `100vw`**）；左侧栏 `[` 键折叠（`220px`/`48px`），顶栏单行 `44px`，支持 `Compact 32px / Comfortable 40px` 双密度切换。 |
| **留白、抗挤压与 RTL 逻辑属性** | 组间距 ≥ 2× 组内距；Flex 图标/头像/复选框强制 `flex-shrink: 0`，截断文本子项强制 `min-width: 0`，文本 Grid 轨道强制 `minmax(0, 1fr)`；全面使用逻辑属性（`ps/pe/ms/me/inset-inline`），DOM 顺序与视觉顺序一致。 |
| **高频弹层瞬开与零回弹动效** | `Cmd/Ctrl+K`、右键菜单与 `S`/`A`/`P`/`M`/`E` 快速选择器 **`0ms` 瞬开**、`150ms ease-out` 退场（`transform-origin` 绑定触发源）；按钮按压 `:not(:disabled):active` 固定 `scale: 0.96`；抽屉/分屏 **`bounce: 0`** 并门控 `prefers-reduced-motion`；**严禁 `transition: all` / `transition-all`**。 |
| **主题切换瞬时冻结** | 浅深主题切换必须执行 `DESIGN.md §5` 的瞬时冻结过渡（注入 `transition: none !important` + 同步刷样式 + 双 `rAF` 移除），杜绝色彩涂抹。 |
| **输入态快捷键旁路** | 所有单键快捷键（`[`, `C`, `F`, `/`, `J`, `K`, `Space`, `S`, `A`, `P`, `M`, `E`, `?`）在输入框与 CodeMirror `.cm-editor` 内必须 100% 静默旁路。 |

### 3.2 `better-ui` 精确值工艺门禁

| 检查维度 | 精确门禁要求 |
| :--- | :--- |
| **同心圆角 (Concentric Radii)** | 对于 `padding <= 24px` 的嵌套容器，严格满足 `R_outer = R_inner + padding + border`（使用 CSS `calc()` 或共享语义变量绑定）。 |
| **触控悬停隔离 (`@media (hover: hover)`)** | 所有 `:hover` 交互样式必须包裹在 `@media (hover: hover)` 内，防止触屏设备产生粘滞悬停（Touch Latch）。 |
| **滚动链隔离 (`overscroll-behavior`)** | 所有可滚动的 Modal、Drawer、Popover、Dropdown Menu 与侧边面板必须显式声明 `overscroll-behavior: contain`。 |
| **深度边框与高对比度兜底** | 使用 OKLCH 语义化的 `--shadow-border`（浅色模式 3 层 / 深色模式 1 层）替代生硬 `1px` 实线边框，并在其下配对 `border: 1px solid transparent` 以保证 `forced-colors` 模式下边框仍可见。 |
| **图像与头像内嵌描边** | 内容图片与头像统一使用 `1px`、`outline-offset: -1px` 的半透明纯黑/纯白 OKLCH 内描边（浅色 `oklch(0 0 0 / 0.1)`，深色 `oklch(1 0 0 / 0.1)`），避免边缘与背景融色。 |
| **图标工艺与字重匹配** | 统一单一图标库，使用 `currentColor`（禁止硬编码 hex `fill`/`stroke`），渲染后的描边宽度随相邻文本字重精确匹配（`400 -> 1.5px`、`500-600 -> 2px`、`700 -> 2.5px`，注意 SVG `viewBox` 缩放）；交互态遵循 outline 默认 / fill 激活；方向性图标在 `[dir="rtl"]` 下正确镜像。 |
| **光学对齐与等宽数字** | 图标+文字按钮在图标侧减少 `2px` 内边距以实现视觉平衡；`#ref`、故事点、WIP 上限与统计表格统一启用 `font-variant-numeric: tabular-nums`。 |

### 3.3 波次 UI 技能路由约束（严禁营销落地页技能）

全仓库严禁加载 `hallmark`、`design-taste-frontend`、`scroll-world`、`banner-design`。各波次按职责加载（详见 [`docs/design/DESIGN.md §9`](docs/design/DESIGN.md)）：

- **`DESIGN.md`**：`design-system` + `better-layout` + `better-motion`
- **`US-#6`（Token & 原语）**：`better-ui` + `better-colors` + `better-typography`
- **`US-#13`（登录 & 壳层）**：`better-layout` + `better-accessibility`
- **`US-#7` & `US-#8`（2D Kanban & 双栏排期）**：`better-layout` + `better-motion` + `better-accessibility`
- **`US-#14`（无损编辑器 & 详情）**：`better-typography` + `better-writing`
- **`US-#9` & `US-#11`（推开式 Peek Dock & `Cmd+K`）**：`better-motion` + `better-accessibility` + `better-layout`
- **`US-#15`（Epics & 中英/RTL）**：`better-layout` + `better-writing`
- **`US-#16` & 全部 UI PR Reviewer**：`better-interface` 7 维度优先级门禁（无障碍 → 布局 → 文案 → 排版 → 色彩 → 表面工艺 → 动效）

> **验证诚实性原则**：若某项检查在当前环境无法覆盖（例如目标实例未开放深色模式），必须在 PR 描述中显式标注为 **`Not verified`**，不得伪造或跳过。

## 4. 开发与提交规范 (Workflow & Commits)

1. **分支命名**：使用语义化前缀，如 `feat/<topic>`、`fix/<topic>`、`docs/<topic>`、`chore/<topic>`、`adr/<number>-<topic>`。
2. **小步 PR**：保持单个 PR 聚焦单一主题；不要将无关重构与新功能混入同一提交。
3. **Commit 信息**：推荐使用 Conventional Commits（如 `docs(governance): add clean-room policy`）。
4. **范围纪律**：提交功能前请先对照 [`docs/architecture/taiga-front-defect-analysis-and-roadmap.md`](docs/architecture/taiga-front-defect-analysis-and-roadmap.md) 中的 Phase 1 MVP 范围，避免未经讨论引入非目标模块（Admin 矩阵 / Wiki / Issues / Jitsi）。

## 5. 文档与链接自检

修改任何 Markdown 文件后，请确认：

- 所有仓库内相对链接均可正常解析且文件存在；
- 不在文档中出现与事实不符的实现状态声明（如 Phase 0 期间不宣称已有运行中前端应用）。
