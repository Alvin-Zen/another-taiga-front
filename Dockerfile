# syntax=docker/dockerfile:1

FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.app.json tsconfig.node.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

FROM nginx:1.27-alpine-slim AS runtime

LABEL org.opencontainers.image.title="another-taiga-front" \
      org.opencontainers.image.description="Clean-room, zero-backend-intrusion modern frontend replacement for Taiga 6" \
      org.opencontainers.image.source="https://github.com/Alvin-Zen/another-taiga-front" \
      org.opencontainers.image.licenses="MIT"

# Install gettext-envsubst only (keeps compressed image well below 25 MB budget)
RUN apk add --no-cache gettext-envsubst

# Configure rootless nginx (UID 101)
RUN sed -i '/^user /d' /etc/nginx/nginx.conf \
    && sed -i -E 's|^pid\s+.*|pid /tmp/nginx.pid;|' /etc/nginx/nginx.conf \
    && chmod 1777 /tmp \
    && chown -R 101:101 /var/cache/nginx /var/log/nginx /etc/nginx/conf.d /usr/share/nginx/html \
    && rm -f /usr/share/nginx/html/50x.html /usr/share/nginx/html/index.html

COPY --chown=101:101 --from=builder /app/dist /usr/share/nginx/html
COPY --chown=101:101 docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --chown=101:101 docker/conf.json.template /etc/taiga/conf.json.template
COPY docker/30-taiga-conf-envsubst.sh /docker-entrypoint.d/30-taiga-conf-envsubst.sh
RUN chmod 0755 /docker-entrypoint.d/30-taiga-conf-envsubst.sh

USER 101:101
EXPOSE 8080
