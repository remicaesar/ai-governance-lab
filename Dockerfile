# Hosted demo image (docs/DEPLOY_RAILWAY.md). Local use does not need it.
# Hosted mode is baked in: the image refuses to start until the demo
# password hash and session secret are provided, and keeps its data on the
# volume mounted at /data.
FROM node:22-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# better-sqlite3 normally installs a prebuilt binary; the toolchain is the fallback if none matches.
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production \
    AIGL_HOSTED=1 \
    AIGL_DATA_DIR=/data

EXPOSE 3000
CMD ["sh", "scripts/start-hosted.sh"]
