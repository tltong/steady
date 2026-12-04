import { listDocuments, transact } from "../../../utils/firebase/crud.js";

const collection = uid => `coachMessages/${uid}/messages`;

export const readMessages = (uid, before) => listDocuments(collection(uid), {
  ...(before ? { filters: [["day", "<", before]] } : {}), order: ["day", "desc"],
});

export function updateMessage(uid, day, key, update) {
  return transact(async transaction => {
    const path = `${collection(uid)}/${day}-${key}`;
    const current = await transaction.read(path);
    const next = update(current);
    if (next) transaction.set(path, next);
    return next;
  });
}
