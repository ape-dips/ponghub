# syntax=docker/dockerfile:1

FROM node:20-slim AS runner

ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
ENV NEXT_PUBLIC_API_BASE_URL=/server
ENV INTERNAL_API_BASE_URL=http://server:5000

RUN corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

EXPOSE 3000

ENV PORT=3000

CMD ["pnpm", "start"]
