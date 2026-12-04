import { jobCanRestart, listDocuments, readDocument, transact, waitForDocument } from "../../../utils/firebase/crud.js";
import { deleteFile, readFile, readProfileFile, uploadFile } from "../../../utils/firebase/storage.js?v=coach-files-3";

const recordPath = (uid, slot) => `coachMedia/${uid}/files/${slot}`;
const generationPath = (uid, slot) => `coachMedia/${uid}/generations/${slot}`;
const referenceSettings = uid => `coachMedia/${uid}/settings/reference`;

export const readMedia = (uid, slot) => readDocument(recordPath(uid, slot));
export const listMedia = uid => listDocuments(`coachMedia/${uid}/files`);
export const readGenerations = uid => listDocuments(`coachMedia/${uid}/generations`);
export const readReferenceSettings = uid => readDocument(referenceSettings(uid));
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
      if (slot === "reference") tx.set(referenceSettings(uid), { slot });
      if (slot === "profile-1") tx.set(generationPath(uid, slot), profileThumbnailJob(uid, path));
      return old?.path;
    });
  } catch (error) {
    await deleteFile(path).catch(() => undefined);
    throw error;
  }
  if (prior) await deleteFile(prior).catch(() => undefined);
  return path;
}

export function selectReference(uid, slot) {
  return transact(async tx => {
    const file = await tx.read(recordPath(uid, slot));
    if (!file?.path) throw new Error("Save that photo before using it as your reference.");
    tx.set(referenceSettings(uid), { slot });
  });
}

export async function removeMedia(uid, slot) {
  const record = recordPath(uid, slot);
  const file = await readMedia(uid, slot);
  if (!file) return;
  await deleteFile(file.path).catch(error => {
    if (error.code !== "storage/object-not-found") throw error;
  });
  await transact(async tx => {
    const current = await tx.read(record);
    if (!current) return;
    if (current.path !== file.path) throw new Error("This file changed in another tab. Reload the profile and try again.");
    tx.delete(record);
  });
}

export async function generateMedia(uid, slot) {
  const path = generationPath(uid, slot);
  const requestId = await transact(async tx => {
    const [prior, settings] = await Promise.all([tx.read(path), tx.read(referenceSettings(uid))]);
    if (prior?.state === "complete") throw new Error("This pose has already been generated.");
    if (!jobCanRestart(prior)) return prior.requestId;
    const referenceSlot = settings?.slot ?? "reference";
    const reference = await tx.read(recordPath(uid, referenceSlot));
    if (!reference?.path) throw new Error("Choose a saved photo or upload a reference first.");
    const nextRequestId = crypto.randomUUID();
    tx.set(path, { uid, slot, state: "queued", requestId: nextRequestId, referenceSlot });
    return nextRequestId;
  });
  return waitForDocument(path, data => data?.requestId === requestId && ["complete", "failed"].includes(data?.state));
}

function profileThumbnailJob(uid, path) {
  return { uid, slot: "profile-1", state: "thumbnail", path, requestId: crypto.randomUUID(), requestedAt: Date.now() };
}

export async function requestProfileThumbnail(uid, expectedPath) {
  const filePath = recordPath(uid, "profile-1");
  const jobPath = generationPath(uid, "profile-1");
  const file = await transact(async tx => {
    const [current, prior] = await Promise.all([tx.read(filePath), tx.read(jobPath)]);
    if (current?.path !== expectedPath) return null;
    if (!current.thumbnail && (prior?.path !== expectedPath || prior.requestedAt <= Date.now() - 60_000)) {
      tx.set(jobPath, profileThumbnailJob(uid, expectedPath));
    }
    return current;
  });
  if (!file || file.thumbnail) return file?.thumbnail;
  const updated = await waitForDocument(filePath, data => data && (data.path !== expectedPath || data.thumbnail), 10_000);
  return updated.path === expectedPath ? updated.thumbnail : null;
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
