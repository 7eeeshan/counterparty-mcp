# Reference for Glama's Docker build form (Admin > Dockerfile). Glama builds and runs the
# server locally over stdio, using src/stdio.ts (in-memory KV, testnet defaults, no secrets).
#   Build steps:   ["npm ci"]
#   CMD arguments: ["npx", "tsx", "src/stdio.ts"]
#   Env schema:    {"type": "object", "properties": {}, "required": []}
FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci
CMD ["npx", "tsx", "src/stdio.ts"]
