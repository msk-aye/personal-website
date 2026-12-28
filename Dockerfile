# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:24-alpine AS build
WORKDIR /app

# Public client-side config (baked into the frontend bundle; not secrets)
ARG VITE_APP_ID
ARG VITE_OAUTH_PORTAL_URL
ENV VITE_APP_ID=$VITE_APP_ID \
    VITE_OAUTH_PORTAL_URL=$VITE_OAUTH_PORTAL_URL

COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
RUN corepack enable && echo "yes" | pnpm install --no-frozen-lockfile --ignore-scripts

COPY . .
RUN pnpm build

# ── Runtime stage ────────────────────────────────────────────────────────────
FROM node:24-alpine
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8083

RUN corepack enable

COPY --from=build /app/package.json /app/pnpm-lock.yaml ./
COPY --from=build /app/patches ./patches
# --store-dir in /tmp keeps the pnpm content-addressable store out of the layer
RUN echo "yes" | pnpm install --prod --no-frozen-lockfile --ignore-scripts --store-dir /tmp/pnpm-store \
    && rm -rf /tmp/pnpm-store
COPY --from=build /app/dist ./dist

EXPOSE 8083
CMD ["node", "dist/index.js"]
