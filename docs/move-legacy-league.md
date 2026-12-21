# Moving the legacy league to a normal league

How to move Tromsø's data from the legacy league (the unprefixed keys) to a normal league
(`g:<id>:`) in production, with `pnpm league:move-legacy` (`client/scripts/move-legacy-league.mjs`,
#413). It runs once, at the rollout of #334, after the `accounts` toggle is on in production.
Takes about 15 minutes.

## What the script does

1. Takes the write locks of the legacy league (`lock:writes`), the new league (`g:<id>:lock:writes`),
   the registry (`groups:lock:writes`) and the accounts (`auth:lock:writes`). Writes wait for it and
   answer 503 after 8 seconds. If another write holds a lock for more than 10 seconds, it changes nothing.
2. Records the move in `groups:legacy-move` (`{id, name, inviteCode, startedAt, finishedAt}`).
3. Copies every key the legacy league owns (`GROUP_DATA_KEYS` in `client/lib/server/groupKeys.mjs`:
   `players`, `matches`, `matches:lastId`, `seasons`, `tournaments`) to `g:<id>:<key>` with Redis'
   `COPY`, then checks each copy is the same text byte for byte. A copy that doesn't match stops it here:
   nothing deleted, registry and accounts unchanged.
4. Registers the league: `{id, keyPrefix: "g:<id>:", name, inviteCode, createdAt}`. The name is the
   legacy league's current name (Tromsø unless renamed). The invite code is the one the legacy league
   already has, else a new one. The legacy league's stored record goes.
5. Moves every membership in `legacy` to the new id, with its role and player, and the member index
   `auth:group-members:legacy` to `auth:group-members:<id>`. It finds the accounts through that index
   and `auth:users`, never a key scan.
6. Checks every copy again, then deletes the legacy keys, then marks the move finished.

Without `--apply` it only prints what it would do. Run again after a finished move, it prints the
league id and changes nothing. Run again after it stopped half way, it finishes the same move
(same id, same invite code).

## Before you start

- **Ship the code that follows the move (#414) first.** With it, once the move has finished (and the
  `accounts` toggle is on), the old URLs redirect (308) to the same page in the new league, the old
  `/backend/...` league routes answer 410 so nothing lands in the old keys, and the legacy league is
  gone from the switcher, the combined Leaderboard and the league lists. Without it the app would
  still show an empty legacy league next to the moved one. #334 later drops the legacy league from
  the code. The new league's id is in `groups:legacy-move` once the move starts.
- **The backup must follow the data.** `kv-backup.yml` exports the legacy league
  (`GET /backend/admin/export`). After the move that's empty, and the nightly backup would write an
  empty `data_archive/season-unknown/`. Until #334 changes the export, disable the workflow after
  step 2 (`gh workflow disable kv-backup.yml`) and enable it again once the export reads the new league.
- Rehearse first: `pnpm league:move-legacy -- --target local` (and `--apply`) against your own
  seeded data (`pnpm redis:seed`), and on the preview keys with `--target preview`.

## Steps

All commands run from `client/`.

0. **T-10 min:** tell everyone not to record matches for about 15 minutes. Finish any open
   tournament or leave it alone; it moves with the rest.

1. **Get the production credentials.** The script reads `KV_REST_API_URL` and `KV_REST_API_TOKEN`:
   ```bash
   vercel env pull --environment production --yes .env.production.local
   ```

2. **Back up.**
   ```bash
   gh workflow run kv-backup.yml
   gh run watch
   git pull
   ```
   The backup has `players`, `matches` and `seasons` only. Also copy these values from the Upstash
   Data Browser to local files (unprefixed keys, not `preview:*`): `players`, `matches`,
   `matches:lastId`, `seasons`, `tournaments`, `groups`, `auth:users`, `auth:group-members:legacy`, and
   `auth:user:<id>` for each account the dry run lists. Then `gh workflow disable kv-backup.yml`
   (see Before you start).

3. **Dry run.**
   ```bash
   pnpm league:move-legacy -- --target production
   ```
   The first line must say `Target: production` and the Upstash host. Check it lists the five keys
   (`matches:lastId` or `tournaments` may say "not stored"), the name you expect, and the accounts
   with a membership in the legacy league. The dry run picks a random id; the real run picks its own.

4. **Run.**
   ```bash
   pnpm league:move-legacy -- --target production --apply
   ```
   It ends with `Done: the legacy league is now <id>.` Note the id.

5. **Check the redirects** (#414, deployed before you start): `https://ponghub.no/players` opens
   `/league/<id>/players`, and `/` is still the combined Leaderboard, without the legacy league.

6. **Check.**
   - `pnpm league:move-legacy -- --target production` says it was already moved to `<id>` and
     changed nothing, with no "Written to the legacy league since" line.
   - `https://ponghub.no/league/<id>` shows the Leaderboard with everyone's ratings as before;
     History, Players and Tournaments show the same as before the move.
   - Sign in: the league switcher shows Tromsø (the new id) with your role.
   - The league's settings show the invite code; share it if it's new (the shared code no longer joins).
   - Tell everyone they can record matches again.

7. **Afterwards:** `rm .env.production.local`. Enable the backup once the export reads the new league
   (`gh workflow enable kv-backup.yml`), run it by hand and check it commits the same data.

## If a step fails

- **Another change holds a lock:** nothing changed. Run step 4 again in a moment.
- **`<key> is a Redis <type>, not a string`:** nothing changed. That key isn't stored as text (an old
  RedisJSON value). Read it in the Upstash Data Browser, save it back as text (the same JSON), then
  run the dry run again.
- **`The copy of <key> ... doesn't match`:** nothing deleted, nobody moved; the legacy league works
  as before. Run step 4 again: it reuses the same id and copies again. If it fails again, stop and
  compare the two values in the Data Browser.
- **It stopped half way** (connection lost, `took too long for its locks`): run step 4 again. It reads
  `groups:legacy-move` and finishes the same move. Every step can run twice.
- **`Written to the legacy league since, not moved`:** someone recorded something in the legacy
  league after the move, before #334 was out. Those keys hold only what was written since. Move it by
  hand: record the same matches again in the new league, then delete the listed keys.
- **Undo a finished move** (only before anyone writes to the new league): in the Data Browser, set
  the values you saved in step 2 back (the five league keys, `groups`, `auth:users`,
  `auth:group-members:legacy` and the account records), then delete `groups:legacy-move`, the
  `g:<id>:*` keys of the five names and `auth:group-members:<id>`.
