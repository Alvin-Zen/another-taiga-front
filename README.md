# another-taiga-front

> 面向存量 **Taiga 6**（`taiga-back` `/api/v1/` + `taiga-events`）的**零后端侵入、容器镜像级 Drop-in** 现代前端替代方案。  
> A clean-room, MIT-licensed, drop-in modern frontend replacement for **Taiga 6** with zero backend modifications required.

> **当前版本：`v0.2.0`（Production Drop-in Release）**  
> 已完成全量生产路由接入、实时同步与容器发布基线：rootless `nginx:alpine`（`< 25 MB`）双模式 `/conf.json` 启动（原生兼容上游 `taiga-docker` `TAIGA_URL` / `TAIGA_WEBSOCKETS_URL` / `TAIGA_SUBPATH` 与 `TAIGA_API_URL` / `TAIGA_EVENTS_URL` / `TAIGA_LEGACY_URL`）、`/api/v1/` 传输层（分页头、单飞 `401` 刷新、同源会话无缝继承、HTTP `400 version` 三路 OCC）、`taiga-events` WebSocket 状态机与实时缓存协调、OKLCH 三层双密度原语、`100dvh` 壳层与推开式 Peek Dock（内嵌完整 `StoryDetailPanel` + CodeMirror 6 无损编辑器）、2D Sticky 看板、双栏冲刺排期台、Epics 聚合进度与中英/RTL 实时切换、`Cmd/Ctrl+K` 全局命令面板、Playwright 容器全链路 E2E 与 GHCR 镜像自动发布流水线。

---

## 1. 项目定位与三方消歧 (Positioning & Disambiguation)

| 项目 | 是什么 | 与本项目的关系 |
| :--- | :--- | :--- |
| **Taiga 6 (`taiga-back` + `taiga-events`)** | 经典自托管开源敏捷项目管理平台（DRF `/api/v1/` + WebSocket `/events`） | **✅ 唯一支持的目标后端** |
| **Tenzu (`taiga-next`)** | Kaleidos 新一代重写产品，采用独立的新架构与 API | **❌ 非目标** |
| **Taiga UI (`taiga-family/taiga-ui`)** | 原 Tinkoff 开源的 Angular UI 组件库 | **❌ 非目标**（仅名称重合） |

---

## 2. `taiga-docker` 一行替换指南 (Drop-in Quickstart)

镜像基于 rootless `nginx:1.27-alpine-slim`（UID `101`，监听 `8080`，压缩体积 **`< 25 MB`**），支持**零重建**双模式运行时配置。

### 模式 A：保留既有 `conf.json` 只读挂载（最高优先级）

在 `taiga-docker` 的 `docker-compose.yml` 中仅替换前端服务 `image` 行（并确保端口映射指向容器 `8080`）：

```yaml
services:
  taiga-front:
    # 原镜像: taigaio/taiga-front:latest
    image: ghcr.io/alvin-zen/another-taiga-front:0.1.0
    read_only: true
    tmpfs:
      - /tmp:rw,mode=1777
      - /var/cache/nginx:rw,uid=101,gid=101
    volumes:
      - ./conf.json:/usr/share/nginx/html/conf.json:ro
    ports:
      - "8080:8080"
```

当检测到 `/usr/share/nginx/html/conf.json` 已存在时，启动脚本 `30-taiga-conf-envsubst.sh` 会自动跳过渲染，确保挂载文件始终生效。

### 模式 B：`TAIGA_*` 环境变量动态渲染（`envsubst`）

若未挂载 `conf.json`，容器启动时自动根据白名单变量渲染配置：

```yaml
services:
  taiga-front:
    image: ghcr.io/alvin-zen/another-taiga-front:0.1.0
    environment:
      TAIGA_API_URL: "/api/v1/"
      TAIGA_EVENTS_URL: "wss://taiga.example.com/events"
      TAIGA_EVENTS_MAX_MISSED_HEARTBEATS: "5"
      TAIGA_EVENTS_HEARTBEAT_INTERVAL_TIME: "60000"
      TAIGA_EVENTS_RECONNECT_TRY_INTERVAL: "10000"
      TAIGA_DEFAULT_LANGUAGE: "zh-hans" # 支持 en / zh-hans / ar / fa / he 等
      TAIGA_PUBLIC_REGISTER_ENABLED: "false"
      TAIGA_LOGIN_FORM_TYPE: "normal"   # normal | ldap
      TAIGA_MAX_UPLOAD_FILE_SIZE: "10485760"
    ports:
      - "8080:8080"
```

> **安全边界：** Nginx 配置强制 `location = /conf.json { try_files /conf.json =404; add_header Cache-Control "no-store, no-cache, must-revalidate" always; }`。配置缺失时返回 HTTP **`404`** 并由启动器展示零依赖诊断屏，绝不回退为 `200 text/html`。

---

## 3. 同源反向代理建议 (Same-Origin Reverse Proxy)

强烈建议将前端 SPA、`taiga-back` 与 `taiga-events` 托管在同一源（Same-Origin）下，以避免 CORS 预检损耗和分页响应头被浏览器屏蔽：

```nginx
server {
    listen 443 ssl http2;
    server_name taiga.example.com;

    # taiga-back REST API
    location /api/ {
        proxy_pass http://taiga-back:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # taiga-events WebSocket 实时事件通道
    location /events {
        proxy_pass http://taiga-events:8888/events;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_read_timeout 3600s;
    }

    # another-taiga-front 静态 SPA
    location / {
        proxy_pass http://taiga-front:8080;
        proxy_set_header Host $host;
    }
}
```

若使用**跨域部署**（`conf.json.api` 与前端不同源），必须在网关/后端显式暴露 Taiga 分页头：

```http
Access-Control-Expose-Headers: x-paginated, x-paginated-by, x-pagination-count, x-pagination-current, x-pagination-next, x-pagination-prev
```

---

## 4. 本地开发与验证门禁 (Development & Verification)

```bash
npm ci
npm run dev                  # 本地 Vite 开发服务器（自动提供示例 /conf.json）
npm run lint                 # ESLint 静态检查
npm run typecheck            # TypeScript 严格类型检查
npm test                     # Vitest 单元测试
npm run build                # 生产静态构建（确保 dist/ 不含 conf.json）
node scripts/verify-clean-room-and-craft.mjs  # 许可证合规 + DESIGN.md 工艺门禁
docker build -t another-taiga-front:local .
./scripts/verify-container.sh another-taiga-front:local  # 双模式启动 / 404 / rootless 校验
npm run test:e2e             # Playwright Chromium 全链路 E2E（含真实容器）
```

---

## 5. 核心范围与 Legacy 逃生门

- **Phase 1 工作台范围：** 2D Kanban（双向 Sticky + `36px` 折叠微缩热力条）、Backlog 双栏冲刺排期台（分角色容量水位条）、Epics 聚合进度视图、推开式可调宽 Peek Dock（`420px ~ 55%`）、CodeMirror 6 字节无损 Markdown 编辑器与 HTTP `400` OCC 三路 Diff 裁决、`Cmd/Ctrl+K` 命令面板与单键肌肉记忆流（`[` / `J`/`K` / `Space` / `S`/`A`/`P`/`M`/`E`）。
- **显式非目标：** Admin 权限矩阵、Wiki、Issues、Jitsi 视频会议。上述路由统一提供 **`Open in Legacy Taiga`** 深链逃生门，保留当前路径无损跳转原版 Taiga 6。

---

## 6. 洁净室重写与开源协议 (Clean-Room & License)

- 遵循严格 **Clean-Room** 规格驱动重写政策：仅依赖公开的 `/conf.json`、`/api/v1/*`、`taiga-events` 协议与黑盒 UI 观测，**零复制/零翻译**上游 `kaleidos-ventures/taiga-front`（`MPL-2.0`）的源码、模板、SCSS、SVG/字体或 `locale-*.json` 字符串。
- 以 **[MIT License](LICENSE)** 独立开源发布。

---

## 7. 架构、设计宪章与治理文档索引

| 分类 | 文档 | 说明 |
| :--- | :--- | :--- |
| **文档总索引** | [`docs/README.md`](docs/README.md) | 全部治理、审计、架构、ADR 与设计宪章的结构化入口 |
| **设计宪章** | [`docs/design/DESIGN.md`](docs/design/DESIGN.md) | `100dvh` 空间栅格、三层双密度 OKLCH 令牌、精确动效参数、4 项超越布局与 `better-interface` 七维门禁 |
| **架构决策** | [`docs/adr/0001-tech-stack-and-architecture.md`](docs/adr/0001-tech-stack-and-architecture.md) | 部署、传输、实时同步、交互引擎与 UI 原语 5 大分层决策与失效边界 |
| **治理与合规** | [`docs/governance/clean-room-policy.md`](docs/governance/clean-room-policy.md) | Clean-room 协议边界、禁止资产清单与污染处置流程 |
| **真实实例审计** | [`docs/audits/project-will-will-win-ui-audit.md`](docs/audits/project-will-will-win-ui-audit.md) | 自托管 Taiga 6 实例的 `better-ui` 实测 DOM/CSSOM 审计报告 |
| **缺陷与路线图** | [`docs/architecture/taiga-front-defect-analysis-and-roadmap.md`](docs/architecture/taiga-front-defect-analysis-and-roadmap.md) | 上游缺陷拆解、Pre-Mortem 与分阶段范围矩阵 |
| **贡献规范** | [`CONTRIBUTING.md`](CONTRIBUTING.md) | Clean-room、ADR-first 与 `better-ui` 精确值工艺门禁 |
