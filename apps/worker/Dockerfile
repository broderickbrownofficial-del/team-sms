FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/mock/package.json packages/mock/
COPY apps/worker/package.json apps/worker/
RUN pnpm install --frozen-lockfile --filter @sms/worker --filter @sms/mock --filter @sms/shared
COPY packages/shared packages/shared
COPY packages/mock packages/mock
COPY apps/worker apps/worker
RUN pnpm --filter @sms/shared build && pnpm --filter @sms/worker build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/worker/dist apps/worker/dist
COPY --from=build /app/apps/worker/node_modules apps/worker/node_modules
COPY --from=build /app/packages/shared packages/shared
COPY --from=build /app/node_modules node_modules
WORKDIR /app/apps/worker
CMD ["node", "dist/index.js"]
