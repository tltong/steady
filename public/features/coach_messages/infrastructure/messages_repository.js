import { listDocuments, transact } from "../../../utils/firebase/crud.js";

const collection = uid => `coachMessages/${uid}/messages`;
const messagePath = (uid, day, key) => `${collection(uid)}/${day}-${key}`;

const historyDays = 20;
const historyBatch = 64;

export async function readMessagePage(uid, before) {
  const path = collection(uid);
  const days = new Map();
  let cursor = before;
  const add = row => {
    if (!row.message) return;
    if (!days.has(row.day)) days.set(row.day, []);
    days.get(row.day).push(row);
  };

  while (days.size <= historyDays) {
    const rows = await listDocuments(path, {
      ...(cursor ? { filters: [["day", "<", cursor]] } : {}), order: ["day", "desc"], limit: historyBatch,
    });
    for (const row of rows) add(row);
    if (days.size > historyDays || rows.length < historyBatch) break;

    // The limit can cut a day in half. Complete that day before moving the cursor past it.
    cursor = rows.at(-1).day;
    const boundary = await listDocuments(path, { filters: [["day", "==", cursor]] });
    days.delete(cursor);
    for (const row of boundary) add(row);
  }

  const page = [...days.entries()].slice(0, historyDays);
  return {
    messages: page.flatMap(([, rows]) => rows.sort((a, b) => b.receivedAt - a.receivedAt || a.key.localeCompare(b.key))),
    older: days.size > historyDays ? page.at(-1)[0] : null,
  };
}

export const readLevelUpMessages = uid => listDocuments(collection(uid), {
  filters: [["key", ">=", "level-up:"], ["key", "<", "level-up:\uf8ff"]], order: ["key", "asc"],
});

export function updateMessage(uid, day, key, update) {
  return transact(async transaction => {
    const path = messagePath(uid, day, key);
    const current = await transaction.read(path);
    const next = update(current);
    if (next) transaction.set(path, next);
    return next;
  });
}

export function claimMorningMessages(uid, day, messages) {
  return transact(async transaction => {
    const [legacy, ...existing] = await Promise.all([
      transaction.read(messagePath(uid, day, "welcome")),
      ...messages.map(({ key }) => transaction.read(messagePath(uid, day, key))),
    ]);
    // Use the original slot for new diet greetings so an older tab also sees it as claimed.
    // A separate diet slot means the original slot belonged to the exercise coach.
    const hasSeparateDiet = messages.some(({ moment }, index) => moment.role === "diet" && existing[index]);
    const legacyRole = legacy ? legacy.message?.role ?? (hasSeparateDiet ? "exercise" : "diet") : null;
    const claimed = messages.filter(({ moment }, index) => !existing[index] && moment.role !== legacyRole)
      .map(entry => !legacy && entry.moment.role === "diet" ? { ...entry, key: "welcome" } : entry);
    const receivedAt = Date.now();
    for (const { key, moment } of claimed) {
      transaction.set(messagePath(uid, day, key), { day, key, message: moment, receivedAt, acknowledgedAt: null });
    }
    return claimed;
  });
}
