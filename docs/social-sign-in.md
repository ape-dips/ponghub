# Setting up sign in with GitHub, Google and Microsoft

Sign in with GitHub, Google and Microsoft are Better Auth's providers (#359, #360). Each needs an app registered with the provider, one per place it runs (an OAuth app has one callback URL, or a list of them), and the `accounts` toggle (`NEXT_PUBLIC_TOGGLE_ACCOUNTS=true`). Each is on only where both its variables are set:

| Provider | Variables | Callback URL |
|---|---|---|
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | `/backend/auth/callback/google` |
| Microsoft | `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET` | `/backend/auth/callback/microsoft` |
| GitHub | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | `/backend/auth/callback/github` |

Without them that provider's endpoints answer 404, the sign-in dialog shows no button for it, and `/backend/auth/status` doesn't list it. The dialog shows the buttons in the order Google, Microsoft, GitHub.

**Previews never get sign-in with a provider.** Their URLs change with every deploy, so no app can call them back. The app turns the providers off when `VERCEL_ENV=preview`, even if the variables are set. Previews sign in with email and password.

The variables are secrets: they live in the Vercel project, set for **Production only**, never in the repo. Nothing shows in production until the `accounts` toggle is on there.

**Linking.** A Google or GitHub sign-in with the same email as an existing account joins that account when the provider says the email is verified. A Microsoft sign-in never does: Microsoft's email claim is set by the account's directory and isn't verified by Microsoft, so someone with an account here signs in the way they did before. The rules and the tests are in `docs/accounts.md` (Sign-in methods).

**Privacy page.** Google and Microsoft ask for a privacy policy URL: `https://ponghub.no/privacy` (#422; public, also with the `accounts` toggle off). A change to the providers or scopes updates that page in the same PR.

## GitHub

The app asks for the scopes `read:user user:email`: the email list says which addresses GitHub has verified, and only a verified one joins an existing account with the same email. If an OAuth app already exists from before, change its Authorization callback URL to the one below rather than making a new one.

1. GitHub → Settings → Developer settings → OAuth Apps → **New OAuth App** (or under the organization that should own it).
2. Fill in:
   - Application name: `PongHub`
   - Homepage URL: `https://ponghub.no`
   - Authorization callback URL: `https://ponghub.no/backend/auth/callback/github`
   - Leave **Enable Device Flow** off.
3. Register, then **Generate a new client secret**. Copy it now; GitHub shows it once.
4. In Vercel, project `ponghub` → Settings → Environment Variables, add for **Production only**: `GITHUB_CLIENT_ID` (the app's Client ID) and `GITHUB_CLIENT_SECRET` (the secret from step 3). Or from `client/`: `vercel env add GITHUB_CLIENT_ID production` and `vercel env add GITHUB_CLIENT_SECRET production`.
5. Redeploy production.

## Google

1. [Google Cloud console](https://console.cloud.google.com/) → create a project `PongHub` (or pick one).
2. **Google Auth Platform → Branding** (the OAuth consent screen):
   - App name: `PongHub`
   - User support email: yours
   - App domain: home page `https://ponghub.no`, privacy policy `https://ponghub.no/privacy`
   - Authorized domain: `ponghub.no`
   - Developer contact: your email
3. **Audience**: User type **External**, then **Publish app** so anyone can sign in. In testing mode only the test users you list can. The app asks only for `openid`, `email` and `profile`, which need no verification by Google.
4. **Clients → Create client** → Application type **Web application**, name `PongHub`:
   - Authorized redirect URIs: `https://ponghub.no/backend/auth/callback/google`
   - Leave Authorized JavaScript origins empty: the browser never talks to Google directly.
5. Copy the Client ID and the Client secret.
6. In Vercel, add for **Production only**: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Or from `client/`: `vercel env add GOOGLE_CLIENT_ID production` and `vercel env add GOOGLE_CLIENT_SECRET production`.
7. Redeploy production.

## Microsoft

In your own personal Entra directory, not a work tenant (#364).

1. [Microsoft Entra admin center](https://entra.microsoft.com/) → **App registrations → New registration**:
   - Name: `PongHub`
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts** (the app uses `tenantId: "common"`, so both kinds sign in)
   - Redirect URI: platform **Web**, `https://ponghub.no/backend/auth/callback/microsoft`
2. **Branding & properties**: the optional privacy statement URL is `https://ponghub.no/privacy`.
3. Copy the **Application (client) ID** from the overview.
4. **Certificates & secrets → New client secret**. Copy its **Value** now (not the Secret ID); Entra shows it once. A secret expires (24 months at most), so note the date.
5. **Token configuration → Add optional claim → ID → `email`**. Work and school accounts don't send their email otherwise, and without one the sign-in stops with "Your Microsoft account has no email address".
6. **API permissions**: the default `User.Read` (Microsoft Graph, delegated) is enough. The sign-in asks for `openid profile email User.Read offline_access`, which need no admin consent.
7. In Vercel, add for **Production only**: `MICROSOFT_CLIENT_ID` (the Application ID) and `MICROSOFT_CLIENT_SECRET` (the secret's Value). Or `vercel env add MICROSOFT_CLIENT_ID production` and `vercel env add MICROSOFT_CLIENT_SECRET production`.
8. Redeploy production.

## Local development

1. Add a second callback URL to each app (GitHub allows one per OAuth app, so make a second OAuth app for local use; Google and Microsoft take several redirect URIs, and both allow `http://localhost`):
   - GitHub: Homepage URL `http://localhost:3000`, callback `http://localhost:3000/backend/auth/callback/github`
   - Google: `http://localhost:3000/backend/auth/callback/google`
   - Microsoft: `http://localhost:3000/backend/auth/callback/microsoft`
2. Put the ids and secrets in `client/.env.local` (gitignored), with the toggle on:
   ```env
   NEXT_PUBLIC_TOGGLE_ACCOUNTS=true
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   MICROSOFT_CLIENT_ID=...
   MICROSOFT_CLIENT_SECRET=...
   ```
3. Use the main checkout on port 3000. A linked worktree runs on another port, which the callback URLs don't match; the provider refuses the redirect there.

To see the buttons without real apps (for a design review, say), any non-empty values show them; signing in then fails at the provider.

## Rotating a secret

Make a new secret in the provider's console, update the variable in Vercel, redeploy, then delete the old secret there. Signed-in users stay signed in: sessions don't depend on it. The sign-in state is Better Auth's, signed with `BETTER_AUTH_SECRET`, not with a provider's secret. A Microsoft secret that expires stops Microsoft sign-in until it's replaced, so rotate it before the date you noted.
