FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/mock/package.json packages/mock/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @sms/api --filter @sms/mock --filter @sms/shared
COPY packages/shared packages/shared
COPY packages/mock packages/mock
COPY apps/api apps/api
RUN pnpm --filter @sms/shared build \
  && pnpm --filter @sms/api exec prisma generate \
  && pnpm --filter @sms/api build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/prisma apps/api/prisma
COPY --from=build /app/apps/api/node_modules apps/api/node_modules
COPY --from=build /app/packages/shared packages/shared
COPY --from=build /app/packages/mock packages/mock
COPY --from=build /app/node_modules node_modules
WORKDIR /app/apps/api
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
