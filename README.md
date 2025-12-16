# PongHub

Simple table tennis tracker built with a Next.js client and a Flask API. Player and match data persist in JSON files so the app can run without external services.

## Stack

- Next.js 16 app router UI in `client/`
- TypeScript + Tailwind UI components
- Flask API in `server/`
- Python 3.12 with virtual environment support
- JSON storage in `data/` (or custom path via `PONGHUB_DATA_DIR`)

## Prerequisites

- Node.js 20 with `pnpm` (Corepack included in Node 20)
- Python 3.12

## Running the Server

1. Create and activate a virtual environment:
   ```pwsh
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   ```
2. Install dependencies:
   ```pwsh
   pip install -r server\requirements.txt
   ```
3. Start the API:
   ```pwsh
   python server\app.py
   ```

The server listens on `http://127.0.0.1:5000` and persists matches and players in `data/` by default.

Set `PONGHUB_DATA_DIR` to point at a different directory (for example a mounted volume) if you want the API to read and write data elsewhere. Relative paths resolve from the repository root.

## Running the Client

1. Install dependencies:
   ```pwsh
   pnpm --dir client install
   ```
2. Launch the dev server:
   ```pwsh
   pnpm --dir client dev
   ```

Visit `http://localhost:3000` for the UI. Requests from the browser go through `/backend/*`; server components fall back to `http://127.0.0.1:5000`.

## Notes

- Update both the client and server when changing data contracts; shared types live in `client/lib/types.ts`.
- Achievements, titles, and analytics derive from helpers in `client/lib/playerStats.ts` and `server/app.py`.
- Railway deployments rely on the default Node and Python buildpacks—no Docker configuration is required.
