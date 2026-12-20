FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /srv/tradex
COPY . .
RUN npm ci && npm run build
USER node
ENV NODE_ENV=production
EXPOSE 4100
CMD ["sh","-c","npm run db:migrate && npm run db:seed && exec node apps/api/dist/server.js"]
