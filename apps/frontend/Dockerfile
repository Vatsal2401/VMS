# Multi-stage: build React with Bun/Vite, serve static assets with nginx
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bun.lock* ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/frontend/package.json apps/frontend/package.json
RUN bun install

COPY packages/shared packages/shared
COPY apps/frontend apps/frontend

WORKDIR /app/apps/frontend
# Worker WebRTC signaling URL is baked in at build time (Vite inlines VITE_*).
# Defaults to localhost; on a cloud VM set it to http://<PUBLIC_IP>:8090.
ARG VITE_WORKER_URL=http://localhost:8090
ENV VITE_WORKER_URL=$VITE_WORKER_URL
RUN bun run build

FROM nginx:alpine AS runtime
COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/frontend/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
