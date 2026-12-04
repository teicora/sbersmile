FROM node:20-alpine AS build

WORKDIR /app

ARG VITE_KEYCLOAK_URL=""
ARG VITE_KEYCLOAK_REALM=sbersmile
ARG VITE_KEYCLOAK_CLIENT_ID=pwa
ARG VITE_API_BASE_URL=""
ARG VITE_DEMO_PASSWORD=""
ARG VITE_DEMO_PHONE="+79140000001"
ARG VITE_YANDEX_MAPS_API_KEY=""

ENV VITE_KEYCLOAK_URL=$VITE_KEYCLOAK_URL \
    VITE_KEYCLOAK_REALM=$VITE_KEYCLOAK_REALM \
    VITE_KEYCLOAK_CLIENT_ID=$VITE_KEYCLOAK_CLIENT_ID \
    VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_DEMO_PASSWORD=$VITE_DEMO_PASSWORD \
    VITE_DEMO_PHONE=$VITE_DEMO_PHONE \
    VITE_YANDEX_MAPS_API_KEY=$VITE_YANDEX_MAPS_API_KEY

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY docker-entrypoint-env.sh /docker-entrypoint.d/40-env-config.sh
RUN sed -i 's/\r$//' /docker-entrypoint.d/40-env-config.sh && chmod +x /docker-entrypoint.d/40-env-config.sh

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
