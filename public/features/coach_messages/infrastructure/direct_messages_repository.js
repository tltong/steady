import { observeDocuments, readDocument, readDocumentPage, transact, waitForDocument } from "../../../utils/firebase/crud.js?v=direct-messages-1";
import { deleteFile, uploadFile } from "../../../utils/firebase/storage.js";

const outbox = uid => `coachOutboxes/${uid}/directMessages`;
const inbox = uid => `coachInboxes/${uid}/directMessages`;
const draft = (uid, id, slot) => `coachMessageDrafts/${uid}/${id}/${slot}`;

export const queuedMessage = (uid, id) => readDocument(`${outbox(uid)}/${id}`);
export const uploadDraftPhoto = (uid, id, slot, file) => uploadFile(draft(uid, id, slot), file);
export const removeDraftPhoto = (uid, id, slot) => deleteFile(draft(uid, id, slot));
export const waitForDelivery = (uid, id) => waitForDocument(`${outbox(uid)}/${id}`,
  job => ["sent", "failed"].includes(job?.state), 25_000);
export const sentMessages = (uid, after) => readDocumentPage(outbox(uid), "createdAt", 15, after);
export const receivedMessages = (uid, after) => readDocumentPage(inbox(uid), "sentAt", 15, after);
export const watchUnread = (uid, callback, onError) => observeDocuments(inbox(uid),
  { filters: [["readAt", "==", null]], limit: 1 }, rows => callback(rows.length > 0), onError);
export const readDelivery = (uid, id) => readDocument(`${inbox(uid)}/${id}`);
export async function photoBlob(coach, id, slot) {
  const asset = await readDocument(`coachMessageAssets/${coach}/messages/${id}/photos/${slot}`);
  if (typeof asset?.webp !== "string" || !asset.webp || asset.webp.length > 870_000) {
    throw new Error("This photo is unavailable.");
  }
  return new Blob([Uint8Array.from(atob(asset.webp), character => character.charCodeAt(0))], { type: "image/webp" });
}

export function queueMessage(uid, id, data) {
  return transact(async tx => {
    const path = `${outbox(uid)}/${id}`;
    const previous = await tx.read(path);
    if (!previous) tx.set(path, data);
  });
}

export function markRead(uid, id) {
  return transact(async tx => {
    const path = `${inbox(uid)}/${id}`;
    const item = await tx.read(path);
    if (!item || item.readAt !== null) return;
    tx.set(path, { readAt: Date.now() }, true);
  });
}
