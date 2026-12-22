FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY public public
COPY group.js erase.js image.js client.js ./
RUN npm run build
FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/public public
COPY --from=build /app/node_modules/ws node_modules/ws
COPY server.js package.json ./
USER node
CMD ["node","server.js"]
