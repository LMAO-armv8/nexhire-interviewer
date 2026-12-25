# Images of our app. Build from the root folder with --target web or --target api.
FROM node:22-slim AS source
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/engine-client/package.json packages/engine-client/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM source AS build
RUN npm ci --ignore-scripts --no-audit --no-fund -w @app/contracts -w @app/engine-client -w @app/api -w @app/web
COPY packages packages
COPY apps apps
RUN npm run build -w @app/contracts -w @app/engine-client -w @app/api
# Read at build time. The API is in the same Cloud Run service, at the default address.
ENV WEB_OUTPUT=standalone \
    STORAGE_ORIGIN=https://storage.googleapis.com \
    LIVEKIT_ORIGINS="wss://*.livekit.cloud https://*.livekit.cloud"
RUN npm run build -w @app/web

FROM source AS api
ENV NODE_ENV=production DATABASE_CA_CERT=/app/supabase-ca.crt
COPY engine/supabase-ca.crt ./
RUN npm ci --ignore-scripts --no-audit --no-fund --omit=dev -w @app/contracts -w @app/engine-client -w @app/api && npm cache clean --force
COPY --from=build /app/packages/contracts/dist packages/contracts/dist
COPY --from=build /app/packages/engine-client/dist packages/engine-client/dist
COPY --from=build /app/apps/api/dist apps/api/dist
USER node
CMD ["node", "apps/api/dist/main.js"]

FROM node:22-slim AS web
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
USER node
CMD ["node", "apps/web/server.js"]
