# Setting up sign in with GitHub

Sign in with GitHub (#268) needs a GitHub OAuth app per place it runs, because an OAuth app has one callback URL. It also needs the `accounts` toggle (`NEXT_PUBLIC_TOGGLE_ACCOUNTS=true`). Without `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` the GitHub routes answer 404 and `/backend/auth/status` lists only `password`.

Preview deploys never get GitHub sign-in: their URLs change with every deploy, so no OAuth app can call them back. The app turns it off when `VERCEL_ENV=preview`, even if the variables are set.

## Production

1. GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App** (or under the organization that should own it).
2. Fill in:
   - Application name: `PongHub`
   - Homepage URL: `https://ponghub.no`
   - Authorization callback URL: `https://ponghub.no/backend/auth/github/callback`
   - Leave **Enable Device Flow** off.
3. Register, then **Generate a new client secret**. Copy it now; GitHub shows it once.
4. In Vercel, project `ponghub` → Settings → Environment Variables, add for **Production only**:
   - `GITHUB_CLIENT_ID` = the app's Client ID
   - `GITHUB_CLIENT_SECRET` = the secret from step 3

   Or from `client/`: `vercel env add GITHUB_CLIENT_ID production` and `vercel env add GITHUB_CLIENT_SECRET production`.
5. Redeploy production. Nothing shows until the `accounts` toggle is on there.

## Local development

1. Make a second OAuth app the same way, with:
   - Homepage URL: `http://localhost:3000`
   - Authorization callback URL: `http://localhost:3000/backend/auth/github/callback`
2. Put its id and a secret in `client/.env.local` (gitignored), with the toggle on:
   ```env
   NEXT_PUBLIC_TOGGLE_ACCOUNTS=true
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   ```
3. Use the main checkout on port 3000. A linked worktree runs on another port, which this app's callback URL doesn't match; GitHub refuses the redirect there.

## Rotating the secret

Generate a new client secret on the OAuth app, update `GITHUB_CLIENT_SECRET` in Vercel, redeploy, then delete the old secret on GitHub. Signed-in users stay signed in: sessions don't depend on it.
