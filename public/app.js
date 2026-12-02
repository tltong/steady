const elements = Object.fromEntries(
  Array.from(document.querySelectorAll("[id]"), (element) => [element.id, element]),
);

const isLocal = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
elements.environment.textContent = isLocal ? "Local Firebase environment" : "Firebase workspace";

function setStatus(service, state, label, message) {
  elements[`${service}-status`].dataset.state = state;
  elements[`${service}-status`].textContent = label;
  elements[`${service}-message`].dataset.state = state;
  elements[`${service}-message`].textContent = message;
}

async function fetchJson(url, label) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`${label} returned HTTP ${response.status}.`);
    }
    if (!response.headers.get("content-type")?.includes("application/json")) {
      throw new Error(`${label} did not return JSON.`);
    }
    return await response.json();
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error(`${label} timed out after 15 seconds. Please try again.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

async function loadSdk() {
  let timeout;
  try {
    return await Promise.race([
      import("https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js"),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("Firebase SDK download timed out.")), 15000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function initializeFirebase() {
  elements["firebase-retry"].disabled = true;
  elements["firebase-retry"].setAttribute("aria-busy", "true");
  elements["project-id"].textContent = "Waiting for configuration";
  elements["sdk-version"].textContent = "\u2014";
  setStatus("firebase", "working", "Initializing", "Loading configuration for this site\u2026");
  try {
    const config = await fetchJson("/__/firebase/init.json", "Firebase configuration");
    if (!config || typeof config.apiKey !== "string" || !config.apiKey.trim()
      || typeof config.projectId !== "string" || !config.projectId.trim()) {
      throw new Error("Firebase Hosting returned an incomplete configuration.");
    }
    elements["project-id"].textContent = config.projectId;
    const { initializeApp, getApps, getApp, SDK_VERSION } = await loadSdk();
    const app = getApps().length ? getApp() : initializeApp(config);
    elements["project-id"].textContent = app.options.projectId;
    elements["sdk-version"].textContent = SDK_VERSION;
    setStatus("firebase", "success", "Initialized", "Configuration loaded and Firebase SDK initialized successfully.");
  } catch (error) {
    setStatus("firebase", "error", "Setup needed",
      `${error.message} Open this page through Firebase Hosting or the Hosting emulator, and check your internet connection.`);
  } finally {
    elements["firebase-retry"].disabled = false;
    elements["firebase-retry"].removeAttribute("aria-busy");
  }
}

async function testBackend() {
  elements["backend-test"].disabled = true;
  elements["backend-test"].setAttribute("aria-busy", "true");
  elements["backend-test"].textContent = "Testing backend\u2026";
  elements["round-trip"].textContent = "\u2014";
  elements["server-time"].textContent = "\u2014";
  elements["last-checked"].textContent = "Checking now";
  elements["backend-response"].textContent = "Waiting for the server\u2026";
  setStatus("backend", "working", "Testing", "Sending a request to the health function\u2026");
  const startedAt = performance.now();
  try {
    const result = await fetchJson("/api/health", "Backend health check");
    if (result?.ok !== true || result.service !== "steady"
      || typeof result.serverTime !== "string" || !Number.isFinite(Date.parse(result.serverTime))) {
      throw new Error("The backend returned an unexpected health response.");
    }
    elements["round-trip"].textContent = `${Math.round(performance.now() - startedAt)} ms`;
    elements["server-time"].textContent = new Date(result.serverTime).toLocaleString();
    elements["backend-response"].textContent = JSON.stringify(result, null, 2);
    setStatus("backend", "success", "Healthy", "The backend responded successfully. Your connection is working.");
  } catch (error) {
    const message = `${error.message} Start both Hosting and Functions emulators locally, or deploy the health function and Hosting together.`;
    setStatus("backend", "error", "Check failed", message);
    elements["backend-response"].textContent = JSON.stringify({ ok: false, error: error.message }, null, 2);
  } finally {
    elements["last-checked"].textContent = new Date().toLocaleTimeString();
    elements["backend-test"].disabled = false;
    elements["backend-test"].removeAttribute("aria-busy");
    elements["backend-test"].textContent = "Test backend";
    elements["response-panel"].open = true;
  }
}

elements["firebase-retry"].addEventListener("click", initializeFirebase);
elements["backend-test"].addEventListener("click", testBackend);
initializeFirebase();
