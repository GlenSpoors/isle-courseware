# Runs the jest suite the way the upstream CI does (.github/workflows/test.yaml), without Node or pnpm on the PC.
# Use run.sh in this folder. Debian, not Alpine: mongodb-memory-server needs a glibc MongoDB binary.
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl libcurl4 openssl \
    && rm -rf /var/lib/apt/lists/*
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
RUN corepack enable pnpm

# Not /app: a test pattern in apps/web ("**/app/**") would then match every file.
WORKDIR /isle
ENV MONGOMS_DOWNLOAD_DIR=/opt/mongodb-binaries CI=true HUSKY=0

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml jest.config.js ./
COPY packages ./packages
COPY apps/web ./apps/web
COPY apps/queue ./apps/queue

RUN --mount=type=cache,id=isle-pnpm,target=/pnpm-store \
    pnpm install --no-frozen-lockfile --store-dir /pnpm-store --package-import-method copy

# Same order as the upstream workflow.
RUN for p in icons page-models email-editor common-models utils text-editor components-library page-primitives page-blocks; do \
        pnpm --filter @courselit/$p build || exit 1; \
    done

# Fetch the MongoDB binary now, so test runs need no network.
RUN cd apps/web && node -e "const {MongoMemoryServer}=require('mongodb-memory-server');MongoMemoryServer.create().then(m=>m.stop()).catch(e=>{console.error(e);process.exit(1)})"

CMD ["pnpm", "test"]
