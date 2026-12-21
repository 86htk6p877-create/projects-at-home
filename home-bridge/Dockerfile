# Refresh the digest deliberately and retest both stages together.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app

FROM base AS build
COPY package.json package-lock.json ./
# The bridge does not stream video. Skip dependency hooks such as FFmpeg downloads.
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build && npm prune --omit=dev --ignore-scripts --offline --no-audit --no-fund

FROM base AS runtime
ENV NODE_ENV=production HOME=/home/node
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules/ ./node_modules/
COPY --from=build /app/dist/ ./dist/
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
