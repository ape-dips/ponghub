FROM node:20-bullseye

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip python3-venv curl \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

RUN corepack enable

WORKDIR /app

COPY be-dhack2025/requirements.txt ./be-dhack2025/requirements.txt
RUN python3 -m pip install --upgrade pip \
    && python3 -m pip install --no-cache-dir -r be-dhack2025/requirements.txt

COPY fe-dhack2025/pnpm-lock.yaml fe-dhack2025/package.json ./fe-dhack2025/
WORKDIR /app/fe-dhack2025
RUN pnpm install --frozen-lockfile

WORKDIR /app
COPY . .

WORKDIR /app/fe-dhack2025
RUN pnpm build

WORKDIR /app
RUN python3 -m compileall be-dhack2025

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 3000 5000

ENV PORT=3000 \
    FLASK_RUN_PORT=5000 \
    FLASK_RUN_HOST=0.0.0.0 \
    ENABLE_TITLES=0 \
    NEXT_PUBLIC_API_BASE_URL=/backend \
    INTERNAL_API_BASE_URL=http://127.0.0.1:5000

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
