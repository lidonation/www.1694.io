FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9 AS build
WORKDIR /repo/cms
ENV NEXT_TELEMETRY_DISABLED=1
COPY cms/package.json cms/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY cms/src ./src
COPY cms/scripts/sync-workstreams.mjs cms/scripts/app-models.mjs ./scripts/
COPY cms/next.config.mjs cms/tsconfig.json ./
COPY frontend/content/workstreams.en.json frontend/content/groups.json /repo/frontend/content/
COPY frontend/src/lib/workstreams/schema.mjs /repo/frontend/src/lib/workstreams/
# Webpack's build cache is not used by next start or Payload tooling.
RUN npm run build && rm -rf .next/cache/webpack && npm prune --omit=dev --no-audit --no-fund

FROM node:26.13.1-bookworm-slim@sha256:0042e17d232a87a2cd485be1da7900fca4d10a4ad11b29e9285da1d2e54798c9
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /repo/cms/ ./
COPY cms/entrypoint.sh ./
USER node
EXPOSE 3000
ENTRYPOINT ["sh", "./entrypoint.sh"]
CMD ["./node_modules/.bin/next", "start", "-H", "0.0.0.0"]
