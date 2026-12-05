# syntax=docker/dockerfile:1.7
# Контекст сборки — корень монорепозитория: docker build -f apps/web/Dockerfile .
FROM node:20.19-alpine3.21 AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @sam777/shared -w @sam777/web --include-workspace-root=false --ignore-scripts --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/web apps/web
ARG VITE_SHOP_PHONE=""
ENV VITE_SHOP_PHONE=${VITE_SHOP_PHONE}
RUN npm run build -w @sam777/web

# nginx без root (uid 101), слушает 8080
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY docker/nginx/nginx.conf /etc/nginx/nginx.conf
COPY docker/nginx/security-headers.conf docker/nginx/locations.conf /etc/nginx/snippets/
COPY docker/nginx/nginx-https.conf /etc/nginx/nginx-https.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
USER 101
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
