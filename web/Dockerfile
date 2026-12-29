# Tienda online. Se construye desde la raíz del repositorio (usa src/).
FROM node:22-alpine
ENV NODE_ENV=production TZ=America/Argentina/Buenos_Aires
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY src /app/src
COPY web/*.js web/index.html ./
COPY package.json /app/
USER node
CMD ["node", "server.js"]
