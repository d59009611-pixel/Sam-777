# syntax=docker/dockerfile:1.7
# Контекст сборки — корень монорепозитория: docker build -f apps/api/Dockerfile .
ARG NODE_IMAGE=node:20.19-alpine3.21

# Компилятор нужен только при сборке: если готовый бинарник argon2 не подходит, node-gyp соберёт его из исходников.
# В итоговый образ компилятор не попадает.
FROM ${NODE_IMAGE} AS build
WORKDIR /app
RUN apk add --no-cache openssl python3 make g++
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci -w @sam777/shared -w @sam777/api --include-workspace-root=false --no-audit --no-fund
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN npm run build -w @sam777/shared \
 && cd apps/api && npx prisma generate && npm run build

# Только production-зависимости (тоже с компилятором), затем копируются в чистый runtime
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
RUN apk add --no-cache openssl python3 make g++
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --omit=dev -w @sam777/shared -w @sam777/api --include-workspace-root=false --no-audit --no-fund \
 && npm cache clean --force

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app
RUN apk add --no-cache openssl tini \
 && mkdir -p /data/uploads && chown node:node /data/uploads \
 && rm -rf /usr/local/lib/node_modules/npm/node_modules/.cache /tmp/*
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY --from=deps /app/node_modules node_modules
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/apps/api/dist apps/api/dist
COPY apps/api/prisma apps/api/prisma
WORKDIR /app/apps/api
# Непривилегированный пользователь; файловая система контейнера в compose — read-only
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/api/health >/dev/null || exit 1
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/src/main.js"]
