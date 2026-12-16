import assert from "node:assert/strict";
import test from "node:test";
import { dietReviewHistory } from "../public/features/programme/pages/dashboard/diet_review_history.js";

function node() {
  return {
    children: [], hidden: true, setAttribute() {},
    replaceChildren(...nodes) { this.children = nodes; },
    append(...nodes) { this.children.push(...nodes); },
    addEventListener(_name, action) { this.action = action; },
  };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test("diet history stays hidden off Diet Plan, does not block, and lists earlier weeks only", async () => {
  globalThis.document = { createElement: node };
  const container = node();
  let count = 0, week = "2026-12-14", respond;
  const history = dietReviewHistory(container, {
    currentWeek: () => week,
    listReviews: () => { count++; return new Promise(r => { respond = r; }); },
    renderReviews: reviews => ({ reviews }),
  });
  history.show(false);
  assert.equal(container.hidden, true);
  assert.equal(count, 0);
  history.show(true);
  history.show(true);
  assert.equal(count, 1);
  assert.equal(container.hidden, false);
  assert.match(container.children[0].textContent, /Loading/);
  const newer = { week, estimate: {} };
  const older = { week: "2026-12-07", estimate: {} };
  respond([newer, older, { week: "2026-12-21" }, null]);
  await tick();
  assert.deepEqual(container.children[0].reviews, [older]);
  history.show(false);
  assert.equal(container.hidden, true);
  history.show(true);
  assert.equal(count, 1);
  week = "2026-12-21";
  history.show(true);
  assert.equal(count, 2);
  respond([newer, older]);
  await tick();
  assert.deepEqual(container.children[0].reviews, [newer, older]);
  delete globalThis.document;
});

test("a failed history read stays isolated and can be retried", async () => {
  globalThis.document = { createElement: node };
  const container = node();
  let calls = 0;
  const history = dietReviewHistory(container, {
    currentWeek: () => "2026-12-14",
    listReviews: async () => {
      if (++calls === 1) throw new Error("offline");
      return [];
    },
    renderReviews: reviews => ({ reviews }),
  });
  history.show(true);
  await tick();
  assert.match(container.children[0].textContent, /Couldn’t load/);
  container.children[1].action();
  await tick();
  assert.equal(calls, 2);
  assert.deepEqual(container.children[0].reviews, []);
  delete globalThis.document;
});
