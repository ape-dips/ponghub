# DHack 2025 Backend

Simple Flask API backing the table tennis score tracker hackathon project. Player and match data seed from the JSON documents in `../data/`, then live in memory for the duration of the process.

## Getting Started

```pwsh
# from the repository root
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r server\requirements.txt
python server\app.py
```

The API starts on `http://127.0.0.1:5000` and is CORS-enabled for the Next.js dev server on port 3000.

To read and write data from a different location (for example a Docker volume), set the `PONGHUB_DATA_DIR` environment variable before launching the server. Relative values resolve from the repository root, and the server will create the directory plus empty JSON files when the path does not exist.

## Authentication

Set the `PONGHUB_SHARED_SECRET` environment variable to enable shared-secret access control. Clients can exchange the code for a signed session token via `POST /auth/login` and must include the token in the `X-Ponghub-Token` header when issuing any POST/PUT/PATCH/DELETE requests. Adjust advanced settings with:
- `FLASK_SECRET_KEY` - signing key for issued tokens (defaults to a development-safe value; override in production).
- `PONGHUB_AUTH_TOKEN_TTL_SECONDS` - token lifetime in seconds (defaults to 604800 / 7 days).
- Environment precedence: runtime variables first, then `.env`, then `.env.development` last for local fallbacks. Create a `.env` file (or set real environment values) with production secrets to override the sample defaults.

- `GET /players` returns the static player list the frontend can consume for quick prototyping.
- `POST /players` adds a new player to `players.json`.
- `PUT /players/<id>` updates an existing player's name.
- `DELETE /players/<id>` removes a player that has no recorded matches.
- `GET /matches` returns the recorded matches sorted from newest to oldest.
- `GET /matchup?player_one=<id>&player_two=<id>` responds with mock statistics (overall record, last game, and head-to-head numbers) that power the match preview UI.
- `POST /matches` records a new match result (payload: `playerOneId`, `playerTwoId`, `winnerId`, `scores`), automatically stamping the server time.

## Data files

- `../data/players.json` - initial roster loaded on startup.
- `../data/matches.json` - match history stored on disk. The server appends new results to this file after each successful POST.
- `../data/achievements.json` - achievement definitions consumed when evaluating unlocks.
- `../data/titles.json` - optional title definitions kept for future features.
