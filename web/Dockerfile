FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV ELECTRON_SKIP_BINARY_DOWNLOAD=1
COPY package*.json ./
RUN npm ci --ignore-scripts
COPY core/ core/
COPY web/ web/
COPY ui/ ui/
COPY assets/ assets/
COPY android/ android/
COPY scripts/build.cjs scripts/build.cjs
RUN node scripts/build.cjs
FROM php:8.3-apache
COPY --from=build --chown=www-data:www-data /app/dist/web/ /var/www/html/app/
