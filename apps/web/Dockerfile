# DUOVERSE web app (Next.js standalone). Build context: repository root.
FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
ARG API_INTERNAL_URL=http://server:4000
ARG NEXT_PUBLIC_SOCKET_URL=
ENV API_INTERNAL_URL=$API_INTERNAL_URL NEXT_PUBLIC_SOCKET_URL=$NEXT_PUBLIC_SOCKET_URL NEXT_TELEMETRY_DISABLED=1
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/engine/package.json packages/engine/
RUN pnpm install --frozen-lockfile --filter @duoverse/web...
COPY tsconfig.base.json ./
COPY packages/engine packages/engine
COPY apps/web apps/web
RUN pnpm --filter @duoverse/web build

FROM node:22-alpine AS run
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
