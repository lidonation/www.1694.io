FROM node:26.13.1-alpine AS base

FROM base AS pnpm
# Same version as "packageManager" in package.json. Node 26 images ship no
# Corepack, so install the pinned release directly.
RUN npm install -g pnpm@12.21.0

###################
# BUILD DEPENDENCIES
###################
FROM pnpm AS dependencies

RUN apk add --no-cache libc6-compat

ENV NODE_ENV build

WORKDIR /usr/src/app

COPY queue-backend/package.json queue-backend/pnpm-lock.yaml queue-backend/pnpm-workspace.yaml ./

RUN pnpm install --frozen-lockfile


#######################
# BUILD FOR PRODUCTION
#######################
FROM pnpm AS build

WORKDIR /usr/src/app

ENV NODE_ENV build

COPY --chown=node:node ./queue-backend/package.json ./
COPY --chown=node:node ./queue-backend/pnpm-lock.yaml ./queue-backend/pnpm-workspace.yaml ./

COPY --chown=node:node --from=dependencies /usr/src/app/node_modules ./node_modules

COPY --chown=node:node ./queue-backend .
# Shared packages, copied into src/ by the build script (scripts/sync-shared-packages.mjs).
COPY --chown=node:node ./scripts/sync-shared-packages.mjs ../scripts/
COPY --chown=node:node ./packages ../packages
# Notice wording the chat messages are written in.
COPY --chown=node:node ./frontend/messages ../frontend/messages
# Design tokens and wordmark the OG kit compiles in (#803).
COPY --chown=node:node ./docs/specs/ui-ux/assets/tokens.json ../docs/specs/ui-ux/assets/tokens.json
COPY --chown=node:node ./docs/specs/ui-ux/assets/brand/1694-wordmark-dark.svg ../docs/specs/ui-ux/assets/brand/1694-wordmark-dark.svg

RUN pnpm run build


FROM pnpm AS runtime-dependencies

RUN apk add --no-cache libc6-compat
WORKDIR /usr/src/app

COPY queue-backend/package.json queue-backend/pnpm-lock.yaml queue-backend/pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile


###################
# PRODUCTION RUNTIME
###################
FROM base AS production

ENV NODE_ENV production

WORKDIR /usr/src/app

COPY --chown=node:node --from=runtime-dependencies /usr/src/app/node_modules ./node_modules
COPY --chown=node:node --from=build /usr/src/app/dist ./

COPY --chown=node:node queue-backend/package.json ./
# Fonts the OG renderer embeds (#793); read from ./assets/og-fonts.
COPY --chown=node:node queue-backend/assets ./assets

EXPOSE 9999

ENV HOSTNAME "0.0.0.0"

USER node

CMD [ "node", "src/main.js" ]