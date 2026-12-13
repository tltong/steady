const { deleteFile, readDocument, readFile, transact } = require("../../../utils/firebase/crud.js");
const { readMessageLink } = require("../../coach_links/coach_links_module.js");
const outbox = (uid, id) => `coachOutboxes/${uid}/directMessages/${id}`;
const inbox = (uid, id) => `coachInboxes/${uid}/directMessages/${id}`;
const draftPhoto = (uid, id, slot) => `coachMessageDrafts/${uid}/${id}/${slot}`;
const sentPhoto = (uid, id, slot) => `coachMessageAssets/${uid}/messages/${id}/photos/${slot}`;

const readOutbox = (uid, id) => readDocument(outbox(uid, id));
const readDraftPhoto = (uid, id, slot) => readFile(draftPhoto(uid, id, slot), 3 * 1024 * 1024);
const removeDraftPhoto = (uid, id, slot) => deleteFile(draftPhoto(uid, id, slot));
const removeSentPhoto = (uid, id, slot) => transact(async tx => tx.delete(sentPhoto(uid, id, slot)));
const saveSentPhoto = (uid, id, slot, bytes) => transact(async tx =>
  tx.set(sentPhoto(uid, id, slot), { webp: bytes.toString("base64") }));

async function changeOutbox(uid, id, change) {
  return transact(async tx => {
    const key = outbox(uid, id);
    const current = await tx.read(key);
    if (!current) return null;
    const next = change(current);
    if (next) tx.set(key, next);
    return next ?? current;
  });
}

async function deliverToStudent(student, id, card) {
  return transact(async tx => {
    const key = inbox(student, `${card.coachId}_${id}`);
    const existing = await tx.read(key);
    if (existing) return existing.coachId === card.coachId;
    const link = await readMessageLink(tx, student);
    if (link?.trainerId !== card.coachId || link.endedAt != null) return false;
    tx.set(key, { ...card, messageId: id, readAt: null });
    return true;
  });
}

module.exports = { readOutbox, changeOutbox, deliverToStudent, readDraftPhoto, removeDraftPhoto, removeSentPhoto, saveSentPhoto };
