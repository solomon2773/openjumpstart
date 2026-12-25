# syntax=docker/dockerfile:1
#
# Builds a small image that runs the site. The same image works on a plain
# Docker server and on AWS, Azure and Google Cloud container services.

FROM node:26-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# No secrets are needed to build. Settings are read when the site starts.
RUN npm run build

FROM node:26-slim AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    MEDIA_DIR=/app/data/media
# .next/standalone holds the server, only the packages it needs, the
# browser files and the database migrations.
COPY --from=build --chown=node:node /app/.next/standalone ./
# Uploaded pictures are kept here unless a storage bucket is set up. Mount a
# volume on it so they survive upgrades.
RUN mkdir -p /app/data/media && chown -R node:node /app/data
VOLUME /app/data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server.js"]
