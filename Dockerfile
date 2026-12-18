# syntax=docker/dockerfile:1

FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-alpine
ARG VERSION=dev
LABEL org.opencontainers.image.title="ADHDial" \
      org.opencontainers.image.description="A calm, self-hosted task, project and notes app built for ADHD minds." \
      org.opencontainers.image.source="https://github.com/TheShield2594/ADHDial" \
      org.opencontainers.image.version="${VERSION}"
# su-exec lets the entrypoint fix /data ownership (bind mounts often arrive root-owned), then drop to the unprivileged `node` user.
# apk upgrade pulls Alpine security fixes (busybox, openssl) that land before a new base image ships.
# The runtime only runs `node`, so drop the bundled npm/npx/corepack: their own dependencies
# (tar, pacote, sigstore, cross-spawn, ...) are most of what image scanners flag.
RUN apk upgrade --no-cache \
 && apk add --no-cache su-exec \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
           /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
           /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production DATA_DIR=/data PORT=8787 HOST=0.0.0.0 NODE_OPTIONS=--disable-warning=ExperimentalWarning
COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY --from=build /app/dist ./dist
COPY server ./server
COPY shared ./shared
COPY deploy/docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1
ENTRYPOINT ["docker-entrypoint.sh"]
# Run node directly (not via npx) so SIGTERM reaches the server and it shuts the database down cleanly.
CMD ["node", "--import", "tsx", "server/index.ts"]
