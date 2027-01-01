# House Projects: the server with the built web app, plus the Claude CLI for estimates. Data lives in /data.
# Built in the full image: installing better-sqlite3 in the slim one fails.
FROM node:22-bookworm AS build
WORKDIR /src
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* && mkdir /data /backups && chown node:node /data /backups
# uid 1000
USER node
RUN curl -fsSL https://claude.ai/install.sh | bash
WORKDIR /app
COPY --from=build --chown=node:node /src/package.json ./
COPY --from=build --chown=node:node /src/node_modules ./node_modules
COPY --from=build --chown=node:node /src/shared/package.json ./shared/
COPY --from=build --chown=node:node /src/shared/dist ./shared/dist
COPY --from=build --chown=node:node /src/server/package.json ./server/
COPY --from=build --chown=node:node /src/server/dist ./server/dist
COPY --from=build --chown=node:node /src/web/dist ./web/dist
ARG GIT_SHA=dev
ENV GIT_SHA=$GIT_SHA \
    PATH="/home/node/.local/bin:${PATH}" \
    NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8340 \
    DATA_DIR=/data
EXPOSE 8340
HEALTHCHECK --interval=60s --timeout=10s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8340/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server/dist/index.js"]
