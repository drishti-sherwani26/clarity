FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY server/src ./server/src
COPY src/lib/academic.ts ./src/lib/academic.ts
RUN npm run build:server

FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/server/dist ./server/dist
ENV NODE_ENV=production
USER node
EXPOSE 5000
CMD ["node","server/dist/api.js"]
