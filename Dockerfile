# Build stage using npm workspaces from root
FROM node:20-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY web/package.json ./web/package.json
RUN npm ci

COPY tsconfig.json ./
COPY server/ ./server/
COPY web/ ./web/

RUN npm run build --workspace=web && npm run build --workspace=server

# Production stage
FROM node:20-alpine AS production
WORKDIR /app

RUN apk add --no-cache dumb-init

COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
COPY web/package.json ./web/package.json
RUN npm ci --omit=dev --workspace=server --include-workspace-root=false

COPY --from=builder /app/server/dist ./dist
COPY --from=builder /app/web/dist ./public

RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001 -G nodejs
USER nodejs

EXPOSE 8080
ENV NODE_ENV=production

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
