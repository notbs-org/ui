FROM node:24.22.3-bookworm-slim@sha256:873f586f3794f52281bd039bf02c048a0be08fde619338f9941bad1eb6b34530 AS build
WORKDIR /workspace
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY angular.json tsconfig.json .postcssrc.json ./
COPY libs/ libs/
COPY src/ src/
COPY public/ public/
COPY scripts/build-info.mjs scripts/
# CI passes the exact source revision; a build without it reports the commit as unknown.
ARG NABS_UI_GIT_SHA=
ARG NABS_UI_BUILT_AT=
RUN NABS_UI_GIT_SHA="$NABS_UI_GIT_SHA" NABS_UI_BUILT_AT="$NABS_UI_BUILT_AT" \
    npm run build -- --output-hashing=all \
    && chmod -R a+rX /workspace/dist/workspace/browser

FROM nginxinc/nginx-unprivileged:1.31.7-alpine@sha256:b5047b9b76845eac124358373c6852377c52e4b05834a47647e955dd91cb8f1e
# Remove this upgrade layer when the reviewed base contains the Alpine fixes. Alpine keeps only the
# newest build of a package, so these are the oldest builds that are good enough.
USER root
RUN apk add --no-cache \
    "brotli-libs>=1.2.1-r0" \
    "busybox>=1.37.0-r35" "busybox-binsh>=1.37.0-r35" "ssl_client>=1.37.0-r35" \
    "curl>=8.23.0-r0" "libcurl>=8.23.0-r0" \
    "libcrypto3>=3.5.10-r0" "libssl3>=3.5.10-r0" \
    "libexpat>=2.11.0-r0" "libxml2>=2.13.9-r5" "libxslt>=1.1.43-r4" \
    "musl>=1.2.6-r3" "musl-utils>=1.2.6-r3" "zlib>=1.4-r0" \
    && mkdir -p -m 0755 /etc/nabs/public
LABEL org.opencontainers.image.title="Not Another Business System Workspace UI" \
      org.opencontainers.image.source="https://github.com/notbs-org/ui" \
      org.opencontainers.image.description="Standalone static Angular workspace"
COPY --chmod=0644 runtime/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/dist/workspace/browser/ /srv/
USER 101:101
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=2s --start-period=5s \
    CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/healthz"]
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
