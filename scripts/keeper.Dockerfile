# CipherRaise keeper: drives every raise forward with permissionless calls.
# Build from the repository root:
#   docker build -f scripts/keeper.Dockerfile -t cipherraise-keeper .
# Run (the key comes from a mounted secret file, never from the image or the repo):
#   docker run -d --name cipherraise-keeper --restart unless-stopped \
#     -v /path/to/secret/keeper-key:/run/secrets/keeper_key:ro \
#     -v cipherraise-keeper-data:/data \
#     -p 127.0.0.1:8080:8080 \
#     cipherraise-keeper
FROM node:24-slim

RUN corepack enable
WORKDIR /app

# Install only the root package's dependencies (viem, the Zama SDK, tsx); the web app is not needed here.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile --filter cipherraise

COPY scripts/keeper.ts scripts/
COPY supabase/functions/_shared supabase/functions/_shared
COPY apps/web/src/data/bsc-testnet.json apps/web/src/data/price-limit.json apps/web/src/data/

RUN mkdir -p /data && chown node:node /data
USER node

ENV PRIVATE_KEY_FILE=/run/secrets/keeper_key \
    KEEPER_STATE_FILE=/data/keeper-state.json \
    KEEPER_HEALTH_PORT=8080

EXPOSE 8080
HEALTHCHECK --interval=60s --timeout=5s --start-period=120s \
  CMD node -e "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["./node_modules/.bin/tsx", "scripts/keeper.ts", "--watch"]
