# Recording matches by voice

A tablet on the wall by the table runs `/match/voice`. Someone taps Record and
says the result in Norwegian, "Aksel slo Marius 11-6", or several in one go:
"Aksel slo Marius elleve fire, elleve åtte, og så vant Marius 11-5". The screen
shows what it heard and saves it after a 5-second countdown, unless someone taps
Cancel or Edit. Then it is straight back to Record, with Undo for 10 seconds.

Anyone can open it from **More → Record by Voice** or the **Record by voice**
button on Record Match. It is full screen, so a **Record Match** link at the
bottom leads back to the site.

**Inside a league** (accounts toggle on) the same page lives at
`/league/<id>/match/voice`. It reads sentences against that league's players,
needs the `match.record` role there, and saves through that league's
`/backend/league/<id>/matches`; the link back stays in the league. The league
routes `/backend/league/<id>/voice` and `/voice/interpret` are built from the
same handler as the legacy ones (`lib/server/routes/voice.ts`). A tablet for a
league starts at `https://ponghub.no/league/<id>/match/voice`.

## How it works

```
Tablet (/match/voice, full screen)
  Record → microphone → 16 kHz mono WAV in the browser (components/voice/useVoiceRecorder.ts)
         → stops by itself 2 s after the last word, 8 s if nobody speaks (or on Stop; at most 45 s)
         → a muted microphone (nothing but zeros, even after Stop) says so and is never sent
  POST /backend/voice  (audio/wav, signed in)
    1. Azure Speech fast transcription, nb-NO, with every player's name as a phrase list
    2. The rules read the sentence against the roster (lib/voice/parseMatchUtterance.ts)
    3. Only if they can't: Azure OpenAI with structured outputs, names limited to the roster
       (lib/server/voice/interpretWithLlm.ts), the answer checked again in code
  ← { transcript, proposals: [match, …] in the order said, reason }
  Countdown card → POST /backend/matches (the same write as the match form)
```

- **Nothing is saved without a person seeing it.** `/backend/voice` and
  `/backend/voice/interpret` only propose a match. Saving is the ordinary
  `POST /backend/matches`, so ratings, locks and validation are unchanged.
- **The rules come first.** "A slo B 11-6", "A vant mot B elleve seks", "B
  tapte mot A 6-11", "A ble slått av B" and "A B 11-7" are read for free and
  instantly, and so are scores run together ("elveni" for 11-9) and the office
  slang "A nulla B" (A won 11-0). A name can be the full name or a first name nobody else has.
  The rules only answer when exactly two known players and two numbers make a
  valid score; anything else goes to the LLM, or back to the user with the reason.
- **No score said means 11-9**, what the office records when nobody remembers
  it. The rules do this only for "A slo B" with nothing after the second name;
  words after it may be a score they can't read, so the LLM decides. The LLM
  says per game whether a score was given ("tre matcher, først vant Aksel, så
  Ida, så Aksel" is three 11-9 games). A score that was said but can't be made
  out is still refused, never turned into 11-9.
- **Several matches go to the LLM.** It returns them in the order said, and a
  score with no names ("…elleve fire, elleve åtte") is another game between the
  same two players. A game said twice in other words ("Åse vant mot Christian
  11-4. Christian tapte mot Åse 11-4.") counts once. Every match is checked as below; if one fails, none are
  proposed, because a match quietly missing from a list is easy to overlook. At
  most 10 per recording.
- **The LLM fixes spelling, it doesn't guess.** Its answer is checked in code
  (`lib/voice/heardInSentence.ts`): both names must sound like a word in the
  sentence ("Kristian" for Christian passes, "grid" for Jørgen doesn't) and both
  scores must have been said ("null av", MAI's spelling of "nulla", counts as
  11-0). Otherwise the user hears why and tries again.
- **A first name two players share asks which one.** "Siri slo Morten 11-3"
  with Morten M and Morten K proposes the match with a button for each Morten
  (`lib/voice/playerChoices.ts`). Save is off and the countdown waits until one
  is tapped. One tap answers that name in every match of the recording, and
  "Morten M slo Morten" needs no tap: the other Morten is the only one left. A
  surname or initial must really be said: "Morten med 11-3" is not Morten M.
- **The keys stay on the server.** The browser sends audio to PongHub, never
  to Azure.
- `POST /backend/voice/interpret` takes `{ "transcript": "…" }` and answers
  the same as `/backend/voice`. The e2e tests and `pnpm voice:eval` use it.

## Setting it up

Without the Speech variables, `/backend/voice` answers 503 and the page says
"Voice recording is not set up". Without the OpenAI variables, the rules alone
read the sentences.

| Variable | Example | |
|---|---|---|
| `AZURE_SPEECH_ENDPOINT` | `https://swedencentral.api.cognitive.microsoft.com` | the AI Services resource's region (its own `https://ais-ponghub-prod.cognitiveservices.azure.com` works too) |
| `AZURE_SPEECH_KEY` | | its key |
| `AZURE_SPEECH_MODEL` | `MAI-Transcribe-2.5` | optional: an enhanced-mode model instead of the standard nb-NO one |
| `AZURE_OPENAI_ENDPOINT` | `https://swedencentral.api.cognitive.microsoft.com` | optional, the LLM fallback: the same resource |
| `AZURE_OPENAI_API_KEY` | | the same key |
| `AZURE_OPENAI_DEPLOYMENT` | `gpt-4.1-mini` | the deployment name |

The resources live in the **sandbox-dhack** subscription
(`ca0512ec-2226-4cd6-b7dc-64eebdf792aa`), which is not connected to the hub,
one resource group per environment in **Sweden Central**. Sweden Central has
fast transcription, phrase lists, MAI-Transcribe and Azure OpenAI, and keeps
the audio in the EU.

| | Dev (`.env.local`) | Prod (`ponghub.no` and previews) |
|---|---|---|
| Resource group | `rg-ponghub-dev` | `rg-ponghub-prod` |
| AI Services resource | `ais-ponghub-dev` | `ais-ponghub-prod` |

Each is one AI Services (Foundry) resource: Speech and the OpenAI deployment
share its endpoint and key. They were made with the az CLI, no Terraform:

```bash
S=ca0512ec-2226-4cd6-b7dc-64eebdf792aa
ENV=dev   # or prod
az provider register -n Microsoft.CognitiveServices --subscription $S --wait
az group create -n rg-ponghub-$ENV -l swedencentral --subscription $S \
  --tags environment=$ENV stage=$ENV managed_by=az-cli app=ponghub
az cognitiveservices account create -n ais-ponghub-$ENV -g rg-ponghub-$ENV -l swedencentral \
  --subscription $S --kind AIServices --sku S0 --custom-domain ais-ponghub-$ENV --yes \
  --tags environment=$ENV stage=$ENV managed_by=az-cli app=ponghub
az cognitiveservices account deployment create -n ais-ponghub-$ENV -g rg-ponghub-$ENV \
  --subscription $S --deployment-name gpt-4.1-mini --model-name gpt-4.1-mini \
  --model-version 2025-04-14 --model-format OpenAI --sku-name GlobalStandard --sku-capacity 100

# The key, for the variables above:
az cognitiveservices account keys list -n ais-ponghub-$ENV -g rg-ponghub-$ENV \
  --subscription $S --query key1 -o tsv
```

A new custom domain can take several minutes to resolve. Until it does, calls
fail with `ENOTFOUND`; the regional endpoint works with the same key at once,
which is what Vercel uses. Both deployments run at capacity 100 (100k tokens a
minute, still paid per token): at 20 the eval's parallel calls hit 429s.

On Vercel, the endpoints, the model and the deployment are committed in
`client/.env.vercel.production` and `client/.env.vercel.preview` (both use the
prod resource). The two keys are secrets: they live in the Vercel project for
Production and Preview, marked sensitive. The dev values go in
`client/.env.local` to try it locally.

Cost is negligible: a result is about 3 seconds of audio. A hundred matches a
day is under 10 minutes of audio, cents a month.

## Choosing the speech model

`pnpm voice:eval` compares speech set-ups on real recordings. Record clips on the
tablet, by the table, with the room's noise, from as many speakers and dialects
as you can. Put them in `client/voice-clips/` (gitignored: these are colleagues'
voices) with an `expected.json`:

```json
{ "aksel-1.wav": "Aksel 11-6 Marius", "marius-1.wav": "Marius 11-9 Aksel" }
```

The easiest way to get clips is to let the app keep them. Start the dev server
with `PONGHUB_VOICE_CLIPS_DIR=voice-clips/session-1 pnpm dev` and record on
`/match/voice`: every recording is saved there as a WAV file, with a line in
`log.jsonl` saying what Azure heard and what the app read. Turn that log into
`expected.json` by writing down what each person actually said. The setting
is ignored on Vercel.

**Collecting from many people:** `/match/voice/collect` (only there with
`PONGHUB_VOICE_CLIPS_DIR` set, never on Vercel) sits people down one at a time,
using only the Space bar. Space starts, and each person gets 10 results to read: mostly everyday scores, with
11-0, deuce scores and two or three matches at once mixed in. There are no
instructions on screen: how to say it is up to each reader, so the clips cover
the ways people actually say results. Space records, it stops by
itself after a pause (or on Space), and the next result shows at once; Esc throws a
recording away. After the tenth, Space starts the next person. Nothing is
transcribed or checked, and no names are asked for: readers are numbered in the
order they sit down. Each clip is saved as `<reader>-<time>-<result>.wav`
(`04-2026-12-10T14-02-11-…-aksel-11-4-marius.wav`) and listed in the folder's
`expected.json` with the result that was shown, and `collect.jsonl` adds the
reader's number. So the folder is ready to score straight away:

```bash
PONGHUB_VOICE_CLIPS_DIR=voice-clips/collect-1 pnpm dev   # then open /match/voice/collect
pnpm voice:eval -- --clips voice-clips/collect-1
```

Each entry is the winner, the score from the winner's side and the loser, with
names as they are in PongHub. With `pnpm dev` running and the Speech variables
set, the script sends every clip through each set-up in `CONFIGS` (standard
nb-NO with and without the phrase list, MAI-Transcribe-2.5, Soniox), reads the
transcript with the app and prints what each heard, what it read and a score
per set-up. Set `AZURE_SPEECH_MODEL` to the winner. An entry of `(no match)`
means the app should refuse the clip, and refusing it counts as right. Where
the app asks which player a shared first name meant, the eval picks the one in
the expected result and marks it `asked`.

**Reviewing the misses.** Readers don't always say what was on screen, so listen
to the misses before trusting a score. The eval also writes
`<clips>/eval-results.json`, and

```bash
pnpm voice:review -- --clips voice-clips/collect-1   # opens http://localhost:4400
```

lists every clip a set-up got wrong, with a player, the result it should be and
what each set-up heard and read. Per clip: **Fix result** when the reader said
something else (it becomes the expected result), **Should refuse** when the app
was right not to read it, **Keep** for a real miss, and **Delete** only for a
broken recording (the WAV, its `expected.json` entry and its `collect.jsonl`
line go). Don't delete a clip just because the models got it wrong: the score
would rise without the app getting better. Decisions are kept in `review.json`
with the old result; run the eval again to rescore. A `readers.json`
(`{ "01": "male, Tromsø, headset mic" }`, no names) shows each reader's
background on the page.

**Soniox** (`stt-async-v6`, Norwegian as `no`) runs only when `SONIOX_API_KEY`
is set; without it the script skips it with one line. Get a key in the Soniox
Console (console.soniox.com, pay as you go, about $0.10 per hour of audio for
files) and add `SONIOX_API_KEY=...` to `client/.env.local`. Then run
`pnpm voice:eval -- --clips voice-clips/session-1` as usual. The player names go
in as context terms, like Azure's phrase list. Its time covers uploading,
waiting for the job and fetching the text, so it is slower than the Soniox
real-time WebSocket the tablet would use, and not comparable with Azure's
single call. The script deletes the uploaded clip and its transcript
afterwards (Soniox would keep them 30 days). The app itself can't use Soniox
yet: this only tells us whether it hears our clips better.

## The tablet

- **Android (simplest):** Fully Kiosk Browser with a PLUS licence. Start URL
  `https://ponghub.no/match/voice`, and turn on Web Content Settings →
  Enable Microphone Access, which grants the microphone without asking. Keep
  the screen on (the page also asks for a wake lock).
- **iPad:** Safari, Add to Home Screen, then Guided Access (Settings →
  Accessibility) to lock it to the page. Safari may ask for the microphone
  again after a restart.
- **Sign in once** on the tablet with the shared code. Tokens last
  `PONGHUB_AUTH_TOKEN_TTL_SECONDS` (7 days by default). When one runs out, the
  next Record opens the sign-in dialog.
- The page is full screen: no header, nav or screensaver (`FULL_SCREEN` in
  `components/AppShell.tsx`).
