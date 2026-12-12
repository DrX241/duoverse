# DUOVERSE API server (Fastify + Socket.IO). Build context: repository root.
FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache openssl
WORKDIR /app

FROM base AS build
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY packages/engine/package.json packages/engine/
RUN pnpm install --frozen-lockfile --filter @duoverse/server...
COPY tsconfig.base.json ./
COPY packages/engine packages/engine
COPY apps/server apps/server
RUN pnpm --filter @duoverse/server exec prisma generate && pnpm --filter @duoverse/server build

FROM base AS run
ENV NODE_ENV=production
COPY --from=build /app /app
WORKDIR /app/apps/server
EXPOSE 4000
# Apply pending migrations, then start.
CMD ["sh", "-c", "pnpm exec prisma migrate deploy && node dist/main.js"]
