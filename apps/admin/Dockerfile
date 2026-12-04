FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml pnpm-lock.yaml ./
COPY packages/shared/package.json packages/shared/
COPY packages/ui/package.json packages/ui/
COPY packages/mock/package.json packages/mock/
COPY apps/admin/package.json apps/admin/
RUN pnpm install --frozen-lockfile --filter @sms/admin
COPY packages/shared packages/shared
COPY packages/ui packages/ui
COPY packages/mock packages/mock
COPY apps/admin apps/admin
RUN pnpm --filter @sms/admin build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/apps/admin/.next apps/admin/.next
COPY --from=build /app/apps/admin/node_modules apps/admin/node_modules
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/admin/public apps/admin/public
WORKDIR /app/apps/admin
EXPOSE 3001
CMD ["pnpm", "start"]
