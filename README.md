# Steady

A Firebase Hosting site with runtime Firebase initialization and a backend health check.

## Run locally

Use Node.js 22 and the Firebase CLI, signed in to the Firebase project in `.firebaserc`.

```powershell
npm ci --prefix functions
firebase emulators:start --only "hosting,functions" --project steady-da7ef
```

Open <http://localhost:5000>. The Firebase setup card initializes automatically.
Select **Test backend** to call the local health function through the Hosting rewrite.
The test returns server time and displays the round-trip time; it does not read or write database records.

## Firebase configuration

`public/utils/firebase/firebase_app.js` fetches `/__/firebase/init.json`, which Firebase Hosting (or its emulator)
provides for the selected project. The Firebase App SDK is loaded from Google's CDN.
No Firebase API key or web app configuration is embedded in the source.

Serve the page through Firebase Hosting or its emulator. Opening the HTML directly or
using a generic static server does not supply the reserved configuration endpoint or the
backend rewrite. The page reports these failures and provides retry buttons.

Firebase web configuration is public client configuration. Protect any future database
or Storage data with appropriate Firebase Security Rules.

## Backend

The `connection_checks` feature lives under `public/features/` and `functions/features/`.
`functions/index.js` exports the feature's read-only `healthCheck` HTTP function. Hosting
routes `GET /api/health` to it. Its response includes a status, service name, and server time.
Responses are not cached, and methods other than GET and HEAD return HTTP 405.

The function does not use or expose any OpenAI API key or Secret Manager value.

## Test

Run the connection checks against the local Hosting and Functions emulators.

```powershell
firebase emulators:exec --only "hosting,functions" --project steady-da7ef "node --test tests/connection_checks.test.mjs"
```

See the [coding standard](docs/coding-standard.md) for where to place new features and shared code.

## Deploy

```powershell
firebase deploy --only "functions:healthCheck,hosting" --project steady-da7ef
```

Deploy the function and Hosting together so the health route is available. Cloud Functions
deployment requires the project's Blaze plan and the required Google Cloud APIs to be enabled.
The project includes GitHub workflows that deploy Hosting; the command above is needed to
publish the new function as well.
