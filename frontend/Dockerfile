FROM node:26.13.1-alpine AS base

FROM base AS pnpm
# Same version as "packageManager" in package.json. Node 26 images ship no
# Corepack, so install the pinned release directly.
RUN npm install -g pnpm@12.21.0

FROM pnpm AS dependencies
# The desktop test runner is not used by the production image build. Keep
# dependency lifecycle scripts, but avoid its large external binary download.
ENV CYPRESS_INSTALL_BINARY=0
RUN apk add --no-cache libc6-compat
WORKDIR /app

COPY frontend/package.json frontend/pnpm-lock.yaml frontend/pnpm-workspace.yaml ./

RUN pnpm install --frozen-lockfile


# Build on top of the installed dependencies instead of copying node_modules
# into a fresh stage (that copy alone cost ~90s per build).
FROM dependencies AS builder

COPY ./frontend .
COPY cms/src/site-display.contract.ts /cms/src/site-display.contract.ts
# Shared, dependency-free feed and timeline contracts; preserve their
# repository-relative paths (src/tests/build/sharedBackendContract.test.ts).
COPY backend/src/activity/activity.types.ts /backend/src/activity/activity.types.ts
COPY backend/src/common/drep-votes.types.ts /backend/src/common/drep-votes.types.ts
COPY backend/src/common/drep-timeline.contract.ts /backend/src/common/drep-timeline.contract.ts
COPY backend/src/attachment/upload-contract.ts /backend/src/attachment/upload-contract.ts
COPY backend/src/interactions/source-ceiling.ts /backend/src/interactions/source-ceiling.ts
COPY backend/src/action-surveys/cip179-answers.contract.ts /backend/src/action-surveys/cip179-answers.contract.ts
COPY backend/src/runtime-config/runtime-settings.contract.ts /backend/src/runtime-config/runtime-settings.contract.ts
# Proposal contract tests also participate in the production TypeScript check.
COPY backend/src/funding-groups/data/catalogue.json /backend/src/funding-groups/data/catalogue.json
COPY backend/src/funding-groups/data/catalogue-v2.json /backend/src/funding-groups/data/catalogue-v2.json
# Token contract tests are included in the production TypeScript check.
COPY docs/specs/ui-ux/assets/tokens.json /docs/specs/ui-ux/assets/tokens.json

ENV NEXT_TELEMETRY_DISABLED=1
# next build exhausts Node's default heap (~2GB in a memory-limited build
# container): "JavaScript heap out of memory".
ENV NODE_OPTIONS=--max-old-space-size=6144

RUN pnpm run build

FROM base AS runner

WORKDIR /app

ENV NODE_ENV=production

ENV NEXT_TELEMETRY_DISABLED=1

RUN apk add --no-cache bash \
  && addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

COPY --from=builder /app/public ./public

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# facilitates using the same image for preview and production with client env from the host
# Only the entrypoint runs in the image; the rest of scripts/ is test and
# Weblate tooling.
COPY --from=builder --chmod=755 /app/scripts/entrypoint.sh ./scripts/entrypoint.sh

USER nextjs

EXPOSE 3000

ENV HOSTNAME "0.0.0.0"

ENV PORT 3000

ENTRYPOINT [ "./scripts/entrypoint.sh" ]

CMD ["node", "server.js"]