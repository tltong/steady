import { initializeFirebaseApp } from "./firebase_app.js";

const sdk = "https://www.gstatic.com/firebasejs/13.4.0/";
const loopback = ["localhost", "127.0.0.1"].includes(location.hostname);

function lazyClient(connect) {
  let client;
  return () => client ??= connect().catch(error => {
    client = undefined;
    throw error;
  });
}

const application = lazyClient(initializeFirebaseApp);

export const authServices = lazyClient(async () => {
  const [authSdk, { app }] = await Promise.all([import(`${sdk}firebase-auth.js`), application()]);
  const auth = authSdk.getAuth(app);
  if (loopback && !auth.emulatorConfig) {
    authSdk.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  }
  return { auth, authSdk };
});

export const firestoreServices = lazyClient(async () => {
  const [firestoreSdk, { app }] = await Promise.all([import(`${sdk}firebase-firestore.js`), application()]);
  const db = firestoreSdk.initializeFirestore(app, { ignoreUndefinedProperties: true });
  if (loopback) firestoreSdk.connectFirestoreEmulator(db, "127.0.0.1", 8080);
  return { db, firestoreSdk };
});

export const storageServices = lazyClient(async () => {
  const [storageSdk, { app }] = await Promise.all([import(`${sdk}firebase-storage.js`), application()]);
  const storage = storageSdk.getStorage(app);
  if (loopback) storageSdk.connectStorageEmulator(storage, "127.0.0.1", 9199);
  return { storage, storageSdk };
});
