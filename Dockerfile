FROM node:20-bullseye

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 python3-pip python3-venv curl \
    && rm -rf /var/lib/apt/lists/*

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

RUN corepack enable

WORKDIR /app

COPY server/requirements.txt ./server/requirements.txt
RUN python3 -m pip install --upgrade pip \
    && python3 -m pip install --no-cache-dir -r server/requirements.txt

COPY client/pnpm-lock.yaml client/package.json ./client/
WORKDIR /app/client
RUN pnpm install --frozen-lockfile

WORKDIR /app
COPY . .

WORKDIR /app/client
RUN pnpm build

WORKDIR /app
RUN python3 -m compileall server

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
