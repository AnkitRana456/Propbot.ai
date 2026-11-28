# API and worker image (same image; the worker overrides the command). Build from the repository root:
#   docker build -f apps/api/Dockerfile -t propbot-api .
# The runtime keeps the monorepo layout and starts in apps/api, exactly like development, so pnpm's workspace links,
# the embeddable widget (../../packages/widget/dist) and the SQL migrations all resolve the same way.

FROM node:20-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9.15.9 --activate

# .dockerignore keeps .env files, node_modules and old builds out of the context
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @propbot/shared build \
 && pnpm --filter @propbot/widget build \
 && pnpm --filter @propbot/api build

FROM node:20-alpine AS runner
ENV NODE_ENV=production
ENV PORT=3000
RUN addgroup --system --gid 1001 nodejs && adduser --system --uid 1001 propbot

COPY --from=builder --chown=propbot:nodejs /app /app
WORKDIR /app/apps/api
USER propbot
EXPOSE 3000

# Apply migrations first with: node dist/migrate.js (render.yaml and docker-compose.prod.yml already do)
CMD ["node", "dist/server.js"]
