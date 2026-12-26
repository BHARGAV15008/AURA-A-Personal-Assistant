FROM node:22-alpine AS deps
WORKDIR /app

# package-lock was generated with legacy peer resolution; mirror local installs.
COPY package*.json ./
RUN npm ci --legacy-peer-deps

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    AURA_DB_PATH=/app/data/aura.db

# Python 3 (stdlib only) runs the local Cyber/AI-ML arsenal tool packs.
RUN apk add --no-cache python3

# node:sqlite is built into Node 22; no native addon toolchain needed.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/scripts/arsenal ./scripts/arsenal
ENV AURA_WORKSPACE_ROOT=/app/data

# Run as an unprivileged user; the SQLite data dir is the only writable path.
RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["node", "server.js"]
