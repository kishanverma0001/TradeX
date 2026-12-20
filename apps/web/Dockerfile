FROM node:22-bookworm-slim AS build
WORKDIR /srv/tradex
COPY . .
RUN npm ci --ignore-scripts && npm exec -- vite build apps/web
FROM nginx:alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /srv/tradex/apps/web/dist /usr/share/nginx/html
EXPOSE 80
