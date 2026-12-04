import { initializeFirebaseApp } from "./firebase_app.js";

const sdk = "https://www.gstatic.com/firebasejs/13.4.0/";
const loopback = ["localhost", "127.0.0.1"].includes(location.hostname);
let services;

async function connect() {
  const [authSdk, firestoreSdk, storageSdk, { app }] = await Promise.all([
    import(`${sdk}firebase-auth.js`),
    import(`${sdk}firebase-firestore.js`),
    import(`${sdk}firebase-storage.js`),
    initializeFirebaseApp(),
  ]);
  const auth = authSdk.getAuth(app);
  const db = firestoreSdk.initializeFirestore(app, { ignoreUndefinedProperties: true });
  const storage = storageSdk.getStorage(app);
  if (loopback) {
    authSdk.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    firestoreSdk.connectFirestoreEmulator(db, "127.0.0.1", 8080);
    storageSdk.connectStorageEmulator(storage, "127.0.0.1", 9199);
  }
  return { auth, db, storage, authSdk, firestoreSdk, storageSdk };
}

export function firebaseServices() {
  return services ??= connect().catch(error => {
    services = undefined;
    throw error;
  });
}
