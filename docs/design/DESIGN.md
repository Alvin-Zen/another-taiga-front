# `another-taiga-front` 设计宪章 (Design Charter)

> **状态：** Active（Phase 0 / `PR #1` 治理基线）  
> **适用范围：** `another-taiga-front` 全站 UI、壳层布局、令牌体系、动效参数、键盘流与自动化 PR 审查门禁。  
> **规范依据：** [`../governance/clean-room-policy.md`](../governance/clean-room-policy.md) · [`../adr/0001-tech-stack-and-architecture.md`](../adr/0001-tech-stack-and-architecture.md) · [`../../CONTRIBUTING.md`](../../CONTRIBUTING.md)

---

## 1. 设计北极星与洁净室边界

`another-taiga-front` 的交互与空间目标不是“换皮复刻 Taiga 6”，而是：

1. **追平 Linear 的克制、空间密度与零延迟键盘流畅度**：单屏 `100dvh` 紧凑工作台、留白优先于框线、高频选择器 `0ms` 瞬开、行级单键瞬改免进详情页。
2. **在 Scrum 与二维看板核心痛点上超越 Linear 与 Plane**：双向 Sticky 坐标轴 + `36px` 折叠分段热力条、同屏双栏冲刺排期台 + 分角色故事点容量水位条、桌面端推开式无遮挡可调宽 Peek Dock（`420px` ~ `55%`）、CodeMirror 6 字节级无损 Markdown + `HTTP 400 OCC` 三路可视化 Diff 裁决。
3. **严格 Clean-Room 合规**：零复制上游 `kaleidos-ventures/taiga-front` 的 CSS、模板、SVG sprite、字体或 `locale-*.json` 字符串。所有视觉令牌、图标（`lucide-react`）与文案均为独立设计编写。

---

## 2. `100dvh` 全视口单屏工作台空间栅格 (`better-layout`)

### 2.1 视口与 Flex/Grid 抗溢出铁律

- 根应用壳层固定为 **`height: 100dvh; width: 100%; overflow: hidden`**。
  - **严禁**使用 `width: 100vw`（桌面滚动条会引发横向溢出）。
  - **严禁**使用裸 `height: 100vh`（移动端工具栏与软键盘会导致视口裁切）。
- 处于 Flex 或 Grid 内的主工作区容器必须显式声明 **`min-width: 0; min-height: 0`**，确保 Push-Aside Peek Dock 分屏挤压、超长标题省略号与横向滚动容器均正常工作。

### 2.2 留白优先于分割线（Space Over Lines）

按以下优先级组织界面层级：
1. **负空间（默认首选）**：组间距必须 **≥ 2× 组内距**（例如组内 `6px`/`8px`，组间 `16px`/`20px`）。
2. **背景色阶（次选）**：仅在可拖拽卡片、选中行、面板区分时引入低反差表面色阶。
3. **分割线（最后手段）**：仅用于高密度虚拟化行表与双向 Sticky 坐标轴边界，使用低对比度 `--border-hairline`，严禁“厚边框 + 大留白”双重叠加。

### 2.3 可折叠左侧导航栏与单行 `44px` 顶部全局栏

```text
+-----------------------------------------------------------------------+
| Topbar (44px, single row)                                             |
| [Project Breadcrumb] [Kanban|Backlog|Epics] [Filters] [Density|Theme|Legacy|Primary CTA] |
+------------+----------------------------------------+-----------------+
| Left Rail  | Main Stage (flex: 1 1 0%; min-width:0) | Peek Dock       |
| 220px or   | (2D Kanban / Split Backlog / Epics)    | 420px ~ 55%     |
| 48px ([)   |                                        | (Push-Aside)    |
+------------+----------------------------------------+-----------------+
```

| 壳层区域 | 精确规格 | 交互与可访问性要求 |
| :--- | :--- | :--- |
| **左侧导航栏 (`--sidebar-w-*`)** | 展开态 **`220px`** / 紧凑图标态 **`48px`** | 支持单键 `[`（非输入态）与按钮一键切换，状态持久化至 `localStorage`；`48px` 态所有图标按钮必须挂接键盘可达的 Radix `<Tooltip />` 标签。 |
| **顶部全局栏 (`--topbar-h`)** | 固定单行 **`44px`**（拒绝多层臃肿表头） | 顺序：项目面包屑切换 → 视图切换（`Kanban` / `Backlog` / `Epics`）→ 内联过滤胶囊 + 清空 → 尾部控件（`Compact 32px / Comfortable 40px` 双密度切换、瞬时浅深主题切换、`Open in Legacy Taiga` 逃生门、视图主动作）。 |
| **单视图主动作纪律** | 每个视图最多 **1 个** 主填充 CTA | 次级操作超过 **3 个** 时收进溢出 `<DropdownMenu />`，避免顶栏拥挤与视觉噪声。 |

---

## 3. 三层 OKLCH Token 架构与双密度系统 (`design-system` + `better-ui`)

组件代码内**严禁**出现裸 hex 颜色；全部样式按 **Primitive → Semantic → Component / Density** 三层令牌引用：

1. **Primitive 层**：原始 OKLCH 色阶、基于 `4px` 的间距刻度、整数圆角基准（`--radius-control: 0.375rem`）、缓动与时长常量。
2. **Semantic 层（`:root, [data-theme="light"]` & `[data-theme="dark"]`）**：
   - `--surface-canvas`, `--surface-panel`, `--surface-card`, `--surface-hover`, `--surface-popover`
   - `--text-primary`, `--text-secondary`, `--text-muted`
   - `--border-hairline`, `--focus-ring`, `--image-outline-color`
   - `--shadow-border`：浅色模式 3 层环境+边缘阴影，深色模式 1 层半透明亮边，**必须配对 `border: 1px solid transparent`** 确保 `forced-colors: active` 下边框不丢失。
3. **Component & Dual-Density 层（`[data-density="compact"]` 默认 & `[data-density="comfortable"]`）**：

| 密度 Token | `compact`（默认） | `comfortable` | 用途 |
| :--- | :--- | :--- | :--- |
| `--row-h` | **`32px`** | **`40px`** | Backlog / Sprint / Epic 列表行高 |
| `--card-pad` | **`8px`** | **`12px`** | Kanban 卡片内边距 |
| `--card-gap` | **`6px`** | **`8px`** | 卡片/行组内元素间距（组间 ≥ 2×） |
| `--cell-px` | **`10px`** | **`12px`** | 单元格/行水平内边距 |
| `--control-h` | **`28px`** | **`32px`** | 顶栏胶囊与行内控件高度 |
| `--avatar-size` | **`20px`** | **`24px`** | 卡片/列表指派人头像尺寸 |

- **同心圆角 (`padding <= 24px`)**：统一通过 CSS `calc()` 推导 `R_outer = R_inner + padding + border`。
- **数字稳定性**：所有 `#ref`、故事点、WIP 计数、进度与容量数字强制启用 `.tabular-nums`（`font-variant-numeric: tabular-nums`）。

---

## 4. 卡片与列表行共享解剖契约及 RTL 逻辑属性

Kanban 卡片、Backlog 行、Sprint 行与 Epic 行必须共享一致的纵向对齐边缘与两段式 DOM 顺序：

```text
Leading Identifying Zone                         Trailing Metadata Zone
[Checkbox] [#ref] [StatusIcon] [Title (flex:1)]  [Blocked] [Epic Pill] [Points] [Avatar]
```

| 区域 | 成员顺序与硬约束 |
| :--- | :--- |
| **前导识别区（Leading）** | `[可选复选框 flex-shrink:0]` → `[#ref ID tabular-nums flex-shrink:0]` → `[状态图标 16px flex-shrink:0]` → `[标题 flex:1 1 auto min-width:0]`（列表单行 `truncate`，卡片最多 2 行；完整标题可通过 Peek Dock / 键盘可达 Tooltip 查看）。 |
| **尾部元数据区（Trailing）** | `[阻塞图标 flex-shrink:0]` → `[史诗色标胶囊 max-width:140px min-width:0 truncate; 色点 flex-shrink:0]` → `[故事点徽章 tabular-nums text-end flex-shrink:0]` → `[指派头像 flex-shrink:0 1px -1px oklch 内描边]`。 |

### 硬性布局与 RTL 约束

- 图标、头像、复选框、色点与图标按钮包装层必须声明 **`flex-shrink: 0`**（防止被压成椭圆/胶囊）。
- 任意需要省略号或换行的 Flex 子元素必须声明 **`min-width: 0`**；任意承载长文本/表格的 CSS Grid 弹性轨道必须使用 **`minmax(0, 1fr)`**（禁止裸 `1fr`）。
- 全面使用 CSS 逻辑属性与 Tailwind v4 逻辑工具类（`ps-*`, `pe-*`, `ms-*`, `me-*`, `inset-inline-*`, `border-inline-*`, `text-start`, `text-end`）。
- 视觉顺序必须与 DOM 顺序一致（**严禁**用 `flex-direction: row-reverse` 或 `order` 重排内容）；仅方向性图标通过 `<Icon directional />` 应用 `rtl:-scale-x-100`。进度条与容量水位条从行内起始边自然填充。

---

## 5. 零延迟微交互与精确动效参数表 (`better-motion`)

| 交互元素 / 场景 | 入场 (Enter) | 退场 (Exit) | 缓动 / 曲线 / Origin | 关键铁律 |
| :--- | :--- | :--- | :--- | :--- |
| **高频弹层**（`Cmd/Ctrl+K`、右键菜单、`S`/`A`/`P`/`M`/`E` 选择器、过滤下拉） | **`0ms`（瞬开）** | **`150ms`** | `ease-out` (`opacity: 0`, `scale: 0.97`)；`transform-origin` 绑定触发源变量（禁止 `origin-center`） | 每天触发数十次的弹层跳过入场动画，杜绝拖沓感。 |
| **行 / 控件悬停** | **`100ms`** | **`100ms`** | `ease-out`，仅过渡 `background-color, color` | 必须包裹在 `@media (hover: hover)` 内。 |
| **按钮按压反馈** | **`150ms`** | **`150ms`** | `ease-out`，`scale: 0.96` | 仅作用于 `:not(:disabled):active`；禁用态不缩放；支持 `<Button static />` 退出。 |
| **抽屉 / Push-Aside Peek Dock / `[` 侧栏折叠** | **`250ms`** | **`200ms`** | `cubic-bezier(0.2, 0, 0, 1)` 或 `{ type: "spring", duration: 0.35, bounce: 0 }` | **`bounce` 严格为 `0`**；拖拽调节宽度时 `transition: none`；Dock 已开时 `J`/`K` 切卡内容 **`0ms` 瞬切**。 |
| **居中模态框**（`<OccConflictDialog />`、新建冲刺） | **`200ms`** | **`150ms`** | `ease-out`；入场从 `scale(0.98)`（禁止 `< 0.98`），退场至 `scale(0.99)` | 滚动体强制 `overscroll-behavior: contain`。 |

### 强制动效守卫

1. **`prefers-reduced-motion: reduce`**：关闭全部位移动画、宽度滑移、模糊与入退场缩放，降级为瞬时切换或 `120ms` 透明度淡入淡出（可保留 `0.96` 瞬时按压反馈）。
2. **主题切换瞬时冻结 (`switchThemeInstant`)**：杜绝浅深色切换时的全页色彩涂抹：
   ```ts
   export function switchThemeInstant(nextTheme: 'light' | 'dark'): void {
     const style = document.createElement('style');
     style.append(document.createTextNode('*,*::before,*::after{transition:none !important}'));
     document.head.append(style);
     document.documentElement.dataset.theme = nextTheme;
     void document.body.offsetHeight; // 强制同步样式刷新
     requestAnimationFrame(() => {
       requestAnimationFrame(() => style.remove());
     });
   }
   ```
3. **禁止模式**：严禁 `transition: all` / `transition-all`、严禁 `will-change: all`、严禁在悬停/开关类上挂载 `@keyframes` 动画、严禁 `bounce > 0`。

---

## 6. 全局与行级肌肉记忆键盘流矩阵

`ActiveStoryTarget` 解析优先级：当前指针悬停卡片/行（`data-story-ref`）> 当前 `J`/`K` 游标焦点卡片/行。

| 快捷键 | 作用域 | 行为 |
| :--- | :--- | :--- |
| `Cmd/Ctrl+K` | 全局 | **`0ms` 瞬开**命令面板（跳转 `#ref`、切视图/双栏排期、切密度/主题、Legacy 逃生门） |
| `[` | 全局 | 折叠/展开左侧导航栏（`220px` ⇄ `48px`） |
| `C` | 全局 | 唤起新建用户故事 |
| `F` / `/` | 全局 | 聚焦当前视图内联过滤搜索 |
| `?` | 全局 | 打开快捷键速查弹窗 |
| `Esc` | 全局 | 关闭顶层弹层/选择器/Peek Dock 并精确归还焦点至触发元素 |
| `J` / `K` | 列表 / 看板 / Dock | 游标移动至下一张 / 上一张可见卡片（Dock 已打开时 **`0ms` 瞬切**内容） |
| `Space` | `ActiveStoryTarget` | 秒开 / 秒关 Push-Aside Peek Dock（`?peek=us-<ref>`） |
| `Enter` | `ActiveStoryTarget` | 打开 Peek Dock 或确认当前选择器 |
| **`S`** | `ActiveStoryTarget` | **`0ms` 瞬开**状态选择器并乐观 `PATCH` |
| **`A`** | `ActiveStoryTarget` | **`0ms` 瞬开**指派人选择器 |
| **`P`** | `ActiveStoryTarget` | **`0ms` 瞬开**分角色/总故事点选择器 |
| **`M`** | `ActiveStoryTarget` | **`0ms` 瞬开**目标冲刺（Milestone）移入选择器 |
| **`E`** | `ActiveStoryTarget` | **`0ms` 瞬开**史诗（Epic）关联选择器 |

> **100% 输入态静默旁路铁律**：当按下 `metaKey` / `ctrlKey` / `altKey`（`Cmd/Ctrl+K` 除外），或焦点位于 `input`、`textarea`、`select`、`[contenteditable="true"]`、`[cmdk-input]`、`[role="combobox"]` 或 CodeMirror 6 `.cm-editor` 内时，所有单键快捷键必须 100% 静默旁路。

---

## 7. 超越 Linear / Plane 的 4 项结构级设计

### 7.1 二维 Kanban (`US-#7`)：双向 Sticky 坐标轴与 `36px` 折叠微缩分段热力条

- 使用单一二维滚动视口（`overscroll-behavior: contain`），并设置 `scroll-padding-block-start: 36px` 匹配吸顶栏高度，防止键盘聚焦项落入吸顶栏下方。
- 顶栏状态列头 `position: sticky; inset-block-start: 0; z-index: 20`；左轨泳道头 `position: sticky; inset-inline-start: 0; z-index: 15`；左上交汇角 `z-index: 30`；显式承载 `swimlane: null` 未归类桶。
- **泳道折叠态（固定 `36px` 单行）**：在单行内联渲染**各状态卡数微缩分段热力条**（按语义状态 OKLCH 色比例分段 + `tabular-nums` 总数与 WIP 超限告警），站会中无需展开泳道即可一眼识别瓶颈列。

### 7.2 同屏双栏冲刺排期台 (`US-#8`)：独立双滚与分角色故事点容量水位条

- Backlog 支持一键切换「单流列表」与「**左待办池 ∥ 右目标冲刺桶**」双栏规划工作台：`grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)`，两侧各自独立滚动（`overscroll-behavior: contain`）。
- 右侧目标冲刺顶部实时渲染**分角色容量水位条**：遍历 `project.roles` 中 `computable === true` 的角色（如 Front / Back / QA），将 `story.points[String(role.id)]` 映射至 `project.pointsMap[pointId].value` 聚合计算，以分段填充条 + `tabular-nums` 展示；拖卡或按 `M` 键分配冲刺时水位条 **`0ms` 乐观实时跳变**。

### 7.3 推开式无遮挡可调宽 Peek Dock (`US-#9`)：`420px ~ 55%` 并排分屏

- **桌面端（`>= 1024px`）**：`?peek=us-42` 默认采用 **Push-Aside 并排分屏**，挤压主工作区（`main-stage { flex: 1 1 0%; min-width: 0 }`），绝不遮挡二维看板最右侧状态列。
- **无级调节分割条**：`role="separator"`、`aria-orientation="vertical"`、`12px` 命中带 / `1px` 视觉细线，宽度钳制在 **`clamp(420px, var(--peek-dock-w, 480px), 55%)`**，支持鼠标拖拽与左右方向键微调（拖拽期间 `transition: none`），结果持久化至 `localStorage`。
- **窄屏降级（`< 1024px`）**：自动降级为模态浮层抽屉（`overscroll-behavior: contain`），保持相同的 `?peek=us-42` URL 状态与 `Space`/`J`/`K`/`Esc` 遍历。

### 7.4 无损协同确定性 (`US-#5` + `US-#14`)：字节零篡改 + 三路 OCC 可视化 Diff 裁决

- CodeMirror 6 原始 Markdown 缓冲区保证：打开既有故事未编辑描述并保存/取消时，**`description` 字节流 100% 零篡改**（不重写空行、列表符、表格空格或内联 HTML）。
- `HTTP 400 body.version` 三路字段 diff（`baseSnapshot` / `localPatch` / `latestServer`）：异字段并发自动静默变基并轻提示；同字段冲突弹出并排可视化 Diff `<OccConflictDialog />`（*Yours* vs *Server*，逐字段支持 *保留本地* / *采用远端* / *复制草稿*）。

---

## 8. 文案克制、排版抗压与多语言弹性 (`better-writing` + `better-typography`)

- 界面文案直白、简短、动作导向；错误提示必须交代原因与可执行下一步，禁止空话与术语堆砌。
- 文本容器使用 `max-width` 与 `min-height`，**禁止**用固定像素宽高框死按钮或标题（预留 30%–50% 翻译膨胀空间）。
- `<StoryDetailPanel />` 内部采用 `@container` 容器查询，无缝适配 `420px` Peek Dock 分屏与全宽详情页 `/project/$slug/us/$ref`。

---

## 9. 波次 UI 技能绑定矩阵与 `better-interface` 七维审查门禁

遵守 `ui-skill-router` 互斥原则：**全仓库严禁加载**营销/落地页生成技能（`hallmark`、`design-taste-frontend`、`scroll-world`、`banner-design`）。

| 范围 / 波次 | 卡片 | 必读 / 强制加载技能 |
| :--- | :--- | :--- |
| **设计宪章编写与修订** | `docs/design/DESIGN.md` | `design-system` + `better-layout` + `better-motion` |
| **纯工程 / 传输 / 协议** | `US-#12` (CI & 依赖) / `US-#5` (API) / `US-#10` (`taiga-events`) | 非 UI 旁路（加载 **0** 个 UI 技能） |
| **Token 与基础原语库** | `US-#6` | `better-ui` + `better-colors` + `better-typography` |
| **登录与 `100dvh` 壳层** | `US-#13` | `better-layout` + `better-accessibility` |
| **2D Kanban & 双栏排期** | `US-#7`, `US-#8` | `better-layout` + `better-motion` + `better-accessibility` |
| **无损编辑器与详情页** | `US-#14` | `better-typography` + `better-writing` |
| **推开式 Dock & 命令流** | `US-#9`, `US-#11` | `better-motion` + `better-accessibility` + `better-layout` |
| **Epics 与中英/RTL 适配** | `US-#15` | `better-layout` + `better-writing` |
| **全链路验收 & 自动 Reviewer** | `US-#16` 及全部 UI PR 评审 | **`better-interface` 7 维优先级门禁**（无障碍 → 布局 → 文案 → 排版 → 色彩 → 表面工艺 → 动效） |
