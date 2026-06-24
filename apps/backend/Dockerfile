# Bun + Hono backend
FROM oven/bun:1 AS base
WORKDIR /app

# Install deps (cache layer). Monorepo: shared package is copied in too.
COPY package.json bun.lock* ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/backend/package.json apps/backend/package.json
RUN bun install

# Source
COPY packages/shared packages/shared
COPY apps/backend apps/backend

WORKDIR /app/apps/backend
EXPOSE 3000
# Runs migrations then starts the server (see apps/backend/src/index.ts)
CMD ["bun", "run", "start"]
