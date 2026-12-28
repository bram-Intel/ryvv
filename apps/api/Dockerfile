# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/tsconfig.json ./packages/shared/
COPY packages/db/package.json packages/db/tsconfig.json ./packages/db/
COPY apps/api/package.json apps/api/tsconfig.json ./apps/api/
RUN pnpm install --frozen-lockfile

FROM deps AS builder
COPY packages/shared/src ./packages/shared/src
COPY packages/db/src ./packages/db/src
COPY packages/db/migrations ./packages/db/migrations
COPY apps/api/src ./apps/api/src
RUN pnpm --filter @ryvv/shared build \
  && pnpm --filter @ryvv/db build \
  && pnpm --filter @ryvv/api build

FROM base AS runner
ENV NODE_ENV=production
ENV PORT=4000
ENV HOST=0.0.0.0
WORKDIR /app

RUN addgroup -S ryvv && adduser -S ryvv -G ryvv
COPY --from=builder --chown=ryvv:ryvv /app/node_modules ./node_modules
COPY --from=builder --chown=ryvv:ryvv /app/packages/shared ./packages/shared
COPY --from=builder --chown=ryvv:ryvv /app/packages/db ./packages/db
COPY --from=builder --chown=ryvv:ryvv /app/apps/api ./apps/api

USER ryvv
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/health || exit 1

WORKDIR /app/apps/api
CMD ["node", "--import", "./dist/instrument.js", "dist/server.js"]
