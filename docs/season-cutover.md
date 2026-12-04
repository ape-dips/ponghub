# Season cutover runbook

How to end season N and start season N+1 in production. Takes ~10 minutes.

## Why the order matters

- **The backup workflow names its folder after the *currently active* season.** If it runs after the
  flip but before `matches` is cleared, the old season's matches land in the new season's folder.
  This happened on 2026-05-29 (commits `02c1bcb`, `9e44691`, `fb094e2`).
- **Player stats are recalculated on writes only, for the active season, from everything in `matches`.**
  - Clear `matches` *before* flipping and someone records a match → season N's stored stats are
    overwritten with that single match.
  - Flip *before* clearing and someone records a match → only season N+1 is polluted, and the next
    match after clearing recalculates it cleanly. So: **flip first, clear immediately after.**
- **Never edit `players`.** Season N stats live on each player under `seasons["N"]`; that's the history.
- Match IDs keep counting after `matches` is cleared: `matches:lastId` holds the highest ID ever
  handed out (#139). Leave that key alone. Still finish any open tournament first: its games belong
  to the old season.

## Steps

0. **T-10 min:** tell everyone not to record matches for ~10 minutes. Finish any open tournament.

1. **Back up while season N is still active.**
   ```bash
   gh workflow run kv-backup.yml
   gh run watch
   git checkout main && git pull
   git show --stat HEAD   # must touch data_archive/season_N/ only
   ```
   Also copy the `seasons`, `matches` and `players` values from the Upstash Data Browser
   (`mutual-dove-40327`) to local files. Use the unprefixed keys, not `preview:*`.

2. **Find the winner** (highest season-N ELO) and cross-check against the ponghub.no leaderboard:
   ```bash
   node -e 'const N="3";const p=require("./data_archive/season_"+N+"/players.json");p.filter(x=>x.seasons?.[N]?.matchesPlayed>0).sort((a,b)=>b.seasons[N].finalElo-a.seasons[N].finalElo).slice(0,3).forEach(x=>console.log(x.id,x.name,Math.round(x.seasons[N].finalElo)))'
   ```

3. **Edit the `seasons` key** (start from the live value, not the archive):
   - Season N: `"isActive": false`, add `"seasonWinnerId": <id>` (a number, not a string).
   - Append season N+1 with `"isActive": true`. Template:
     ```json
     {
       "id": 4,
       "name": "Season 4",
       "startDate": "2026-09-25T14:30:00.0000001+01:00",
       "endDate": "2027-01-22T13:00:00.0000000+01:00",
       "isActive": true,
       "mmr": { "minMargin": 2, "maxMargin": 11, "baseCoefficient": 32, "initialRating": 1000 }
     }
     ```
   - Exactly one season may be active. Validate the JSON before saving. Invalid JSON breaks the site.
   - Timezone: Norway is `+02:00` in summer and `+01:00` in winter. The season N+1 `startDate` should
     equal the season N `endDate`.

4. **Immediately set `matches` to `[]`.** Leave `players` and `tournaments` alone.

5. **No redeploy needed.** Services are built fresh from Redis on every request, so the edits take
   effect immediately. (Before `fix/remove-caching`, warm instances kept the old season in memory
   and a redeploy was required.) If `seasons/current` still shows season N a minute later, redeploy
   anyway: `vercel inspect ponghub.no`, then `vercel redeploy <that-url> --target production`.

6. **Verify.**
   - `curl https://ponghub.no/backend/seasons/current` returns season N+1.
   - Leaderboard: everyone is at `initialRating`, the countdown points to the new `endDate`, and the
     season N winner icon shows.
   - Tell everyone they can record matches again.

7. **Afterwards:** the next scheduled backup (18:00 UTC) creates `data_archive/season_N+1/`, which is
   expected. Don't trigger the workflow manually between steps 3 and 5.
