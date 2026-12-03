# Steady

Steady is a weight loss programme on Firebase Hosting, Authentication, Firestore, Storage and Cloud Functions. The programme includes member tracking, coach plans and photos, and the admin plan editor.

## Run locally

Use Node.js 24, Java 21, and the Firebase CLI.

```sh
npm ci --prefix functions
firebase emulators:start --project demo-steady --only auth,firestore,storage,functions,hosting
```

Open <http://127.0.0.1:5000>. The demo uses emulator data for accounts, plans, and files. The connection checks are at `/status` and use the existing `/api/health` function.

To try the admin editor, start the emulators and run the bootstrap command from a Bash terminal. It reads the PIN from standard input.

```sh
read -rsp 'Local admin PIN: ' steady_admin_pin
printf '%s\n' "$steady_admin_pin" | GCLOUD_PROJECT=demo-steady FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node functions/scripts/bootstrap_admin.js
unset steady_admin_pin
```

Sign in as `tltong2` and open Admin to set the initial diet rules. The settings take effect on the displayed Monday.

## Firebase setup

- Enable the **Email/Password** provider in Firebase Authentication. The forms accept username and six-digit PIN, and the web app derives an internal email identifier for Firebase Auth. Firebase Auth stores and verifies the credential. The Firestore member profile is keyed by Firebase UID.
- Keep the existing `OPENAI_API_KEY` in Secret Manager and grant the Functions runtime service account access. The coach photo and meal estimate functions run from Firestore events. The app stores original uploads and generated photos in Firebase Storage.
- Use the Firebase Hosting configuration served at `/__/firebase/init.json`. Allow the Hosting origin to read authorized files through the Firebase Storage SDK, including in the bucket's CORS policy.
- Create `tltong2` as a member from the live signup page. Open **Admin setup** while signed in to get the Firebase account ID. Grant the `steadyAdmin` custom claim to that verified account ID through **Deploy Steady Firebase Functions** on `main`, then sign out and sign back in.
- Deploy the Firestore and Storage rules, enabled background functions, and Hosting configuration together. Firebase Storage and Functions deployments require the Blaze plan and the corresponding Cloud APIs.

## Test

```sh
node --test tests/programme.test.mjs
firebase emulators:exec --project demo-steady --only auth,firestore,storage,functions,hosting "node --test tests/connection_checks.test.mjs"
```

Use local emulator accounts and files for integration checks. A live AI test requires the configured Firebase secret and makes a billable request.

See the [coding standard](docs/coding-standard.md) for feature placement and access rules.

## Deploy

Run **Deploy Steady Firebase Functions** on `main` with the open implementation pull request number, its approved commit SHA, and the production deploy switch enabled. This deploys Firestore and Storage rules, background Functions, and Hosting from the approved commit. An authorized deployer can also release directly from the verified branch:

```sh
firebase deploy --only firestore:rules,storage,functions,hosting --project steady-da7ef
```

Keep the implementation pull request open for production review and merge it to `main` after approval.
