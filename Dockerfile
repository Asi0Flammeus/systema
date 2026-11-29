# Builds the static site. Nothing runs from this image: the host copies /app/dist/client out of it.
FROM oven/bun:1-alpine
WORKDIR /app

# Dependencies first, so this layer is rebuilt only when they change.
COPY package.json ./
RUN bun install

COPY . .
RUN bun scripts/build.ts --out dist/client
