import { fetchJson } from "../fetch_json.js";

const sdkUrl = "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

async function loadSdk() {
  let timeout;
  try {
    return await Promise.race([
      import(sdkUrl),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Firebase SDK download timed out.")), 15000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

export async function initializeFirebaseApp(onProjectLoaded) {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  const config = local ? {
    apiKey: "demo-steady-key",
    projectId: "demo-steady",
    authDomain: "demo-steady.firebaseapp.com",
    storageBucket: "demo-steady.appspot.com",
  } : await fetchJson("/__/firebase/init.json", "Firebase configuration");
  if (!config || typeof config.apiKey !== "string" || !config.apiKey.trim()
    || typeof config.projectId !== "string" || !config.projectId.trim()) {
    throw new Error("Firebase Hosting returned an incomplete configuration.");
  }

  onProjectLoaded?.(config.projectId);
  const { initializeApp, getApps, getApp, SDK_VERSION } = await loadSdk();
  const app = getApps().length ? getApp() : initializeApp(config);
  return { app, sdkVersion: SDK_VERSION };
}
