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
COPY frontend/patches ./patches

RUN pnpm install --frozen-lockfile


# Build on top of the installed dependencies instead of copying node_modules
# into a fresh stage (that copy alone cost ~90s per build).
FROM dependencies AS build-inputs

COPY ./frontend .
COPY cms/src/site-display.contract.ts /cms/src/site-display.contract.ts
# Shared, dependency-free feed and timeline contracts; preserve their
# repository-relative paths (src/tests/build/sharedBackendContract.test.ts).
COPY backend/src/activity/activity.types.ts /backend/src/activity/activity.types.ts
COPY backend/src/common/drep-votes.types.ts /backend/src/common/drep-votes.types.ts
COPY backend/src/common/drep-timeline.contract.ts /backend/src/common/drep-timeline.contract.ts
COPY backend/src/common/offline-allowlist.contract.ts /backend/src/common/offline-allowlist.contract.ts
COPY backend/src/attachment/upload-contract.ts /backend/src/attachment/upload-contract.ts
COPY backend/src/interactions/source-ceiling.ts /backend/src/interactions/source-ceiling.ts
COPY packages/action-surveys/src/cip179-answers.contract.ts /packages/action-surveys/src/cip179-answers.contract.ts
COPY packages/action-surveys/src/transaction-attribution.contract.ts /packages/action-surveys/src/transaction-attribution.contract.ts
# Proposal contract tests also participate in the production TypeScript check.
COPY backend/src/funding-groups/data/catalogue.json /backend/src/funding-groups/data/catalogue.json
COPY backend/src/funding-groups/data/catalogue-v2.json /backend/src/funding-groups/data/catalogue-v2.json
# Token contract tests are included in the production TypeScript check.
COPY docs/specs/ui-ux/assets/tokens.json /docs/specs/ui-ux/assets/tokens.json
# Formatters and OG type names shared with the OG renderer (#803).
COPY packages/og-kit/src/format.ts /packages/og-kit/src/format.ts
COPY packages/og-queue/src/og-types.ts /packages/og-queue/src/og-types.ts
# Runtime settings contract shared with the backends and the CMS (#727).
COPY packages/runtime-config/src/runtime-settings.contract.ts /packages/runtime-config/src/runtime-settings.contract.ts
# Limits of the public API, which its page states (#905).
COPY packages/public-api/src/limits.ts /packages/public-api/src/limits.ts
# Agent tools catalogue (#845). Its zod import resolves through tsconfig.json.
COPY packages/agent-tools/src/activity-tools.ts /packages/agent-tools/src/activity-tools.ts
COPY packages/agent-tools/src/budget-tools.ts /packages/agent-tools/src/budget-tools.ts
COPY packages/agent-tools/src/catalogue-rules.ts /packages/agent-tools/src/catalogue-rules.ts
COPY packages/agent-tools/src/catalogue.ts /packages/agent-tools/src/catalogue.ts
COPY packages/agent-tools/src/constitution-tools.ts /packages/agent-tools/src/constitution-tools.ts
COPY packages/agent-tools/src/drep-tools.ts /packages/agent-tools/src/drep-tools.ts
COPY packages/agent-tools/src/early-treasury-tool.ts /packages/agent-tools/src/early-treasury-tool.ts
COPY packages/agent-tools/src/entity-tools.ts /packages/agent-tools/src/entity-tools.ts
COPY packages/agent-tools/src/fields.ts /packages/agent-tools/src/fields.ts
COPY packages/agent-tools/src/funding-group-tool.ts /packages/agent-tools/src/funding-group-tool.ts
COPY packages/agent-tools/src/governance-action-tools.ts /packages/agent-tools/src/governance-action-tools.ts
COPY packages/agent-tools/src/mcp-limits.ts /packages/agent-tools/src/mcp-limits.ts
COPY packages/agent-tools/src/paging.ts /packages/agent-tools/src/paging.ts
COPY packages/agent-tools/src/note-tools.ts /packages/agent-tools/src/note-tools.ts
COPY packages/agent-tools/src/open-page-tool.ts /packages/agent-tools/src/open-page-tool.ts
COPY packages/agent-tools/src/public-fetcher.ts /packages/agent-tools/src/public-fetcher.ts
COPY packages/agent-tools/src/rationale-text.ts /packages/agent-tools/src/rationale-text.ts
COPY packages/agent-tools/src/search-tool.ts /packages/agent-tools/src/search-tool.ts
COPY packages/agent-tools/src/search.ts /packages/agent-tools/src/search.ts
COPY packages/agent-tools/src/stats-tool.ts /packages/agent-tools/src/stats-tool.ts
COPY packages/agent-tools/src/survey-tools.ts /packages/agent-tools/src/survey-tools.ts
COPY packages/agent-tools/src/tool-error.ts /packages/agent-tools/src/tool-error.ts
COPY packages/agent-tools/src/tool.ts /packages/agent-tools/src/tool.ts
COPY packages/agent-tools/src/voter-tool.ts /packages/agent-tools/src/voter-tool.ts
# The action filters the catalogue shares with the API (#849).
COPY packages/governance-core/src/common/validation/primitives.ts /packages/governance-core/src/common/validation/primitives.ts
COPY packages/governance-core/src/governance-actions/governance-actions.schemas.ts /packages/governance-core/src/governance-actions/governance-actions.schemas.ts

ENV NEXT_TELEMETRY_DISABLED=1
# next build exhausts Node's default heap (~2GB in a memory-limited build
# container): "JavaScript heap out of memory".
ENV NODE_OPTIONS=--max-old-space-size=6144

# Turbopack needs a common root for the app and its sibling contracts.
FROM build-inputs AS builder-turbopack
RUN mkdir /project && mv /app /project/frontend && mv /backend /cms /docs /packages /project/
WORKDIR /project/frontend
RUN pnpm run build:turbopack

FROM build-inputs AS builder
RUN pnpm run build

FROM base AS runtime
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN apk add --no-cache bash \
  && addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

USER nextjs
EXPOSE 3000
ENV HOSTNAME "0.0.0.0"
ENV PORT 3000
ENTRYPOINT [ "./scripts/entrypoint.sh" ]
CMD ["node", "server.js"]

# Opt-in audit image. Preserve the paths relative to Turbopack's tracing root.
FROM runtime AS runner-turbopack
WORKDIR /app/frontend
ENV APP_ROOT=/app/frontend/.next
COPY --from=builder-turbopack --chown=nextjs:nodejs /project/frontend/.next/standalone /app
COPY --from=builder-turbopack --chown=nextjs:nodejs /project/frontend/.next/static ./.next/static
COPY --from=builder-turbopack /project/frontend/public ./public
COPY --from=builder-turbopack --chmod=755 /project/frontend/scripts/entrypoint.sh ./scripts/entrypoint.sh

# Default target used by CI and deployment.
FROM runtime AS runner
WORKDIR /app
COPY --from=builder /app/public ./public

COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# facilitates using the same image for preview and production with client env from the host
# Only the entrypoint runs in the image; the rest of scripts/ is test and
# Weblate tooling.
COPY --from=builder --chmod=755 /app/scripts/entrypoint.sh ./scripts/entrypoint.sh
