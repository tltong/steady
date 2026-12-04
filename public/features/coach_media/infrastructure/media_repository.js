import { jobCanRestart, listDocuments, readDocument, transact, waitForDocument } from "../../../utils/firebase/crud.js";
import { deleteFile, readFile, readProfileFile, uploadFile } from "../../../utils/firebase/storage.js?v=coach-files-3";

const recordPath = (uid, slot) => `coachMedia/${uid}/files/${slot}`;
const generationPath = (uid, slot) => `coachMedia/${uid}/generations/${slot}`;

export const readMedia = (uid, slot) => readDocument(recordPath(uid, slot));
export const listMedia = uid => listDocuments(`coachMedia/${uid}/files`);
export const readGenerations = uid => listDocuments(`coachMedia/${uid}/generations`);
export const getMediaBlob = readFile;
export const getProfileMediaBlob = readProfileFile;

export async function saveMedia(uid, slot, file) {
  const record = recordPath(uid, slot);
  const path = `coaches/${uid}/${slot}/${crypto.randomUUID()}`;
  await uploadFile(path, file);
  let prior;
  try {
    prior = await transact(async tx => {
      const old = await tx.read(record);
      tx.set(record, { path, slot });
      return old?.path;
    });
  } catch (error) {
    await deleteFile(path).catch(() => undefined);
    throw error;
  }
  if (prior) await deleteFile(prior).catch(() => undefined);
  return path;
}

export async function removeMedia(uid, slot) {
  const record = recordPath(uid, slot);
  const prior = await transact(async tx => {
    const old = await tx.read(record);
    if (!old) return null;
    tx.delete(record);
    return old.path;
  });
  if (prior) await deleteFile(prior).catch(() => undefined);
}

export async function generateMedia(uid, slot) {
  const path = generationPath(uid, slot);
  const requestId = await transact(async tx => {
    const prior = await tx.read(path);
    if (prior?.state === "complete") throw new Error("This pose has already been generated.");
    if (!jobCanRestart(prior)) return prior.requestId;
    const nextRequestId = crypto.randomUUID();
    tx.set(path, { uid, slot, state: "queued", requestId: nextRequestId });
    return nextRequestId;
  });
  return waitForDocument(path, data => data?.requestId === requestId && ["complete", "failed"].includes(data?.state));
}

export async function requestSavedThumbnail(uid, slot, expectedPath) {
  const filePath = recordPath(uid, slot);
  const jobPath = generationPath(uid, slot);
  const file = await transact(async tx => {
    const [current, job] = await Promise.all([tx.read(filePath), tx.read(jobPath)]);
    if (current?.path !== expectedPath || job?.state !== "complete" ||
        expectedPath !== `coaches/${uid}/${slot}/${job.requestId}`) return null;
    const now = Date.now();
    if (!current.thumbnail && (job.thumbnailRequestedAt ?? 0) <= now - 60_000) {
      tx.set(jobPath, { thumbnailRequestId: crypto.randomUUID(), thumbnailRequestedAt: now }, true);
    }
    return current;
  });
  if (!file || file.thumbnail) return file?.thumbnail;
  const updated = await waitForDocument(filePath, data => data && (data.path !== expectedPath || data.thumbnail), 9_000);
  return updated.path === expectedPath ? updated.thumbnail : null;
}
