# syntax=docker/dockerfile:1

FROM node:24-bookworm-slim AS node

FROM node AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM scratch AS assets
ADD --chmod=0644 --checksum=sha256:f20113aaa33b3149ec8d6a09b2a7963360e65fafd92d69389987a85bbc3ec7a3 \
    https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-ubuntu24.04-x86_64.deb /audiveris.deb
# Audiveris uses Tesseract's legacy engine, which the default Ubuntu model does not support.
ADD --chmod=0644 --checksum=sha256:daa0c97d651c19fba3b25e81317cd697e9908c8208090c94c3905381c23fc047 \
    https://raw.githubusercontent.com/tesseract-ocr/tessdata/4767ea922bcc460e70b87b1d303ebdfed0897da8/eng.traineddata /eng.traineddata

FROM ubuntu:24.10

# The official installer registers a desktop entry even in this headless image.
RUN --mount=type=bind,from=assets,source=/audiveris.deb,target=/tmp/audiveris.deb \
    mkdir -p /usr/share/applications /usr/share/desktop-directories \
    && apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
        /tmp/audiveris.deb fontconfig fonts-dejavu-core hicolor-icon-theme libgomp1 shared-mime-info \
        poppler-utils tesseract-ocr tesseract-ocr-eng tesseract-ocr-vie \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --no-create-home --shell /usr/sbin/nologin omr

COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=assets /eng.traineddata /opt/tessdata/eng.traineddata

WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY inspect-score.mjs prepare-image.mjs recognize-title.mjs server.mjs ./

ENV AUDIVERIS_BIN=/opt/audiveris/bin/Audiveris \
    TESSDATA_PREFIX=/opt/tessdata \
    LANG=C.UTF-8

USER omr
RUN --mount=type=tmpfs,target=/tmp node --version \
    && GDK_SCALE=1 XDG_CACHE_HOME=/tmp XDG_CONFIG_HOME=/tmp XDG_DATA_HOME=/tmp \
        JAVA_TOOL_OPTIONS=-Djava.awt.headless=true "$AUDIVERIS_BIN" -batch -version

EXPOSE 8080
CMD ["node", "server.mjs"]
