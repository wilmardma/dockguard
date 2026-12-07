# Build the frontend separately; build tools and dependencies do not enter runtime.
FROM node:24-alpine AS frontend
RUN apk upgrade --no-cache \
    && mkdir -p /build \
    && chown node:node /build \
    && echo "=== Frontend builder ===" \
    && cat /etc/os-release \
    && node --version \
    && npm --version
WORKDIR /build
USER node
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci
COPY --chown=node:node index.html vite.config.ts tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
RUN npm run build

FROM python:3.13-alpine
LABEL org.opencontainers.image.title="DockGuard" \
      org.opencontainers.image.description="Dockerfile generation and container image security analysis"
RUN apk upgrade --no-cache \
    && apk add --no-cache ca-certificates \
    && addgroup -g 10001 -S dockguard \
    && adduser -D -H -u 10001 -G dockguard -s /sbin/nologin dockguard \
    && rm -f /bin/su /bin/login /usr/bin/passwd /usr/bin/mkpasswd /usr/bin/cryptpw \
    && find / -xdev -type f -perm /6000 -exec chmod a-s {} + \
    && echo "=== Runtime ===" \
    && cat /etc/os-release \
    && python3 --version
WORKDIR /app
COPY --from=frontend /build/dist ./dist
COPY backend ./backend
ENV DOCKGUARD_BIND=0.0.0.0 DOCKGUARD_CONTAINER=1 PYTHONDONTWRITEBYTECODE=1
USER 10001:10001
EXPOSE 8000
ENTRYPOINT ["python3", "-m", "backend.server"]
