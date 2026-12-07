FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=4000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY index.js metrics.js DbConfig.js TransactionService.js ./

USER node
EXPOSE 4000
CMD ["node", "index.js"]
