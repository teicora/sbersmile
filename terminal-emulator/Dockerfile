FROM node:20-alpine AS build

WORKDIR /app

ARG VITE_KEYCLOAK_URL=""
ARG VITE_KEYCLOAK_REALM=sbersmile
ARG VITE_DEMO_PASSWORD=""

ENV VITE_KEYCLOAK_URL=$VITE_KEYCLOAK_URL \
    VITE_KEYCLOAK_REALM=$VITE_KEYCLOAK_REALM \
    VITE_DEMO_PASSWORD=$VITE_DEMO_PASSWORD \
    VITE_DEMO_PHONE=$VITE_DEMO_PHONE

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build

FROM nginx:alpine

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
