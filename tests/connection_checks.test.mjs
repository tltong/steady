import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { checkBackendHealth } from "../public/features/connection_checks/connection_checks_module.js";

const base = process.env.STEADY_TEST_URL ?? "http://127.0.0.1:5000";
const fetchRoute = globalThis.fetch;
const project = JSON.parse(await readFile(new URL("../.firebaserc", import.meta.url), "utf8"));

function request(path, options = {}) {
  return fetchRoute(new URL(path, base), { signal: AbortSignal.timeout(20000), ...options });
}

test("Hosting serves the programme homepage and its sign-in script", async () => {
  const page = await request("/");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /A steady <em>weight loss<\/em> programme/);
  assert.match(html, /name="username"/);
  assert.match(html, /name="pin"/);
  assert.doesNotMatch(html, /type="email"/);
  const script = await request("/features/account/pages/home/home.js");
  assert.equal(script.status, 200);
  assert.match(script.headers.get("content-type"), /javascript/);
});

test("Hosting serves the connection checks page and its assets", async () => {
  const page = await request("/status");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /Test backend/);

  const assets = [...html.matchAll(/(?:src|href)="(\/features\/[^"\s]+)"/g)];
  assert.equal(assets.length, 2);
  for (const [, path] of assets) {
    const asset = await request(path);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type"), path.endsWith(".css") ? /text\/css/ : /javascript/);
  }

  const response = await request("/__/firebase/init.json");
  if (process.env.STEADY_TEST_PROJECT === project.projects.default) {
    assert.equal(response.status, 200);
    const config = await response.json();
    assert.equal(config.projectId, project.projects.default);
    assert.ok(config.apiKey);
  }
});

test("The web feature accepts the backend health response via the Hosting rewrite", async (t) => {
  t.mock.method(globalThis, "fetch", request);
  const health = await checkBackendHealth();
  assert.equal(health.ok, true);
  assert.equal(health.service, "steady");
  assert.ok(Number.isFinite(Date.parse(health.serverTime)));
});

test("The web feature rejects a response outside the health contract", async (t) => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, service: "steady" }));
  await assert.rejects(checkBackendHealth(), /unexpected health response/);
});

test("The backend supports HEAD and rejects POST", async () => {
  const head = await request("/api/health", { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.match(head.headers.get("cache-control"), /no-store/);
  assert.equal(await head.text(), "");

  const post = await request("/api/health", { method: "POST" });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get("allow"), "GET, HEAD");
});
