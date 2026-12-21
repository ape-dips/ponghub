# Setting up sign in with Google and Microsoft

Sign in with Google and with Microsoft are Better Auth's Google and Microsoft providers (#360). Each needs an app registered with the provider, and the `accounts` toggle (`NEXT_PUBLIC_TOGGLE_ACCOUNTS=true`). Each is on only where both its variables are set:

| Provider | Variables | Callback URL |
|---|---|---|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/backend/auth/callback/google` |
| Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | `/backend/auth/callback/microsoft` |

Without them that provider's endpoints answer 404, the sign-in dialog shows no button for it, and `/backend/auth/status` doesn't list it. The dialog shows the buttons in the order Google, Microsoft, GitHub.

Preview deploys never get them, as with GitHub: their URLs change with every deploy, so no app can call them back. The app turns them off when `VERCEL_ENV=preview`, even if the variables are set.

**Linking.** A Google sign-in with the same email as an existing account joins that account when Google says the email is verified. A Microsoft sign-in never does: Microsoft's email claim is set by the account's directory and isn't verified by Microsoft, so someone with an account here signs in the way they did before. The rules and the tests are in `docs/accounts.md` (Sign in with Google and Microsoft).

## Google

1. [Google Cloud console](https://console.cloud.google.com/) → create a project `PongHub` (or pick one).
2. **Google Auth Platform → Branding** (the OAuth consent screen):
   - App name: `PongHub`
   - User support email: yours
   - App domain: home page `https://ponghub.no`. Google also asks for a privacy policy link; PongHub has no privacy page yet ([#422](https://github.com/ape-dips/ponghub/issues/422)). Leave it empty; if Google won't publish the app without one, publishing waits for that issue.
   - Authorized domain: `ponghub.no`
   - Developer contact: your email
3. **Audience**: User type **External**, then **Publish app** so anyone can sign in. In testing mode only the test users you list can. The app asks only for `openid`, `email` and `profile`, which need no verification by Google.
4. **Clients → Create client** → Application type **Web application**, name `PongHub`:
   - Authorized redirect URIs: `https://ponghub.no/backend/auth/callback/google`
   - Leave Authorized JavaScript origins empty: the browser never talks to Google directly.
5. Copy the Client ID and the Client secret.
6. In Vercel, project `ponghub` → Settings → Environment Variables, add for **Production only**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Or from `client/`: `vercel env add GOOGLE_CLIENT_ID production` and `vercel env add GOOGLE_CLIENT_SECRET production`.
7. Redeploy production.

## Microsoft

In your own personal Entra directory, not the work tenant (#364).

1. [Microsoft Entra admin center](https://entra.microsoft.com/) → **App registrations → New registration**:
   - Name: `PongHub`
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts** (the app uses `tenantId: "common"`, so both kinds sign in)
   - Redirect URI: platform **Web**, `https://ponghub.no/backend/auth/callback/microsoft`
2. Copy the **Application (client) ID** from the overview.
3. **Certificates & secrets → New client secret**. Copy its **Value** now (not the Secret ID); Entra shows it once. A secret expires (24 months at most), so note the date.
4. **Token configuration → Add optional claim → ID → `email`**. Work and school accounts don't send their email otherwise, and without one the sign-in stops with "Your Microsoft account has no email address".
5. **API permissions**: the default `User.Read` (Microsoft Graph, delegated) is enough. The sign-in asks for `openid profile email User.Read offline_access`, which need no admin consent.
6. In Vercel, add for **Production only**: `MICROSOFT_CLIENT_ID` (the Application ID) and `MICROSOFT_CLIENT_SECRET` (the secret's Value). Or `vercel env add MICROSOFT_CLIENT_ID production` and `vercel env add MICROSOFT_CLIENT_SECRET production`.
7. Redeploy production.

Nothing shows until the `accounts` toggle is on there.

## Local development

1. Add a second redirect URI to each app (both allow `http://localhost`):
   - Google: `http://localhost:3000/backend/auth/callback/google`
   - Microsoft: `http://localhost:3000/backend/auth/callback/microsoft`
2. Put the ids and secrets in `client/.env.local` (gitignored), with the toggle on:
   ```env
   NEXT_PUBLIC_TOGGLE_ACCOUNTS=true
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   MICROSOFT_CLIENT_ID=...
   MICROSOFT_CLIENT_SECRET=...
   ```
3. Use the main checkout on port 3000. A linked worktree runs on another port, which the redirect URIs don't match; the provider refuses the redirect there.

To see the buttons without real apps (for a design review, say), any non-empty values show them; signing in then fails at the provider.

## Rotating a secret

Make a new secret in the provider's console, update the variable in Vercel, redeploy, then delete the old secret there. Signed-in users stay signed in: sessions don't depend on it. A Microsoft secret that expires stops Microsoft sign-in until it's replaced, so rotate it before the date from step 3.
