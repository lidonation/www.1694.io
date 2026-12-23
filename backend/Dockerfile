FROM node:26.13.1-alpine AS base

FROM base AS pnpm
# Same version as "packageManager" in package.json. Node 26 images ship no
# Corepack, so install the pinned release directly.
RUN npm install -g pnpm@12.21.0

###################
# BUILD DEPENDENCIES
###################
FROM pnpm AS dependencies

RUN apk add --no-cache libc6-compat postgresql-client

ENV NODE_ENV build

WORKDIR /usr/src/app

COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./

RUN pnpm install --frozen-lockfile


#######################
# BUILD FOR PRODUCTION
#######################
FROM pnpm AS build

WORKDIR /usr/src/app

ENV NODE_ENV build

COPY --chown=node:node ./backend/package.json ./
COPY --chown=node:node ./backend/pnpm-lock.yaml ./backend/pnpm-workspace.yaml ./

COPY --chown=node:node --from=dependencies /usr/src/app/node_modules ./node_modules

COPY --chown=node:node ./backend .
# Shared packages, copied into src/ by the build script (scripts/sync-shared-packages.mjs).
COPY --chown=node:node ./scripts/sync-shared-packages.mjs ../scripts/
COPY --chown=node:node ./packages ../packages
COPY --chown=node:node ./frontend/messages ../frontend/messages

RUN pnpm run build:prod


FROM pnpm AS runtime-dependencies

RUN apk add --no-cache libc6-compat
WORKDIR /usr/src/app

COPY backend/package.json backend/pnpm-lock.yaml backend/pnpm-workspace.yaml ./
RUN pnpm install --prod --frozen-lockfile


###################
# PRODUCTION RUNTIME
###################
FROM base AS production

RUN apk add --no-cache postgresql-client

ENV NODE_ENV production

WORKDIR /usr/src/app

COPY --chown=node:node --from=runtime-dependencies /usr/src/app/node_modules ./node_modules
COPY --chown=node:node --from=build /usr/src/app/dist ./

COPY --chown=node:node backend/package.json ./
COPY --chown=node:node backend/tsconfig.json ./
COPY --chown=node:node backend/scripts ./scripts

EXPOSE 8000

ENV HOSTNAME "0.0.0.0"

USER node

CMD [ "node", "src/main.js" ]
