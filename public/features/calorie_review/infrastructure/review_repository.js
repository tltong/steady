import { jobCanRestart, listDocuments, readDocument, transact, waitForDocument } from "../../../utils/firebase/crud.js";
import { deleteFile, readFile, uploadFile } from "../../../utils/firebase/storage.js";

const root = uid => `calorieReviews/${uid}`;
const reviewPath = (uid, week) => `${root(uid)}/weeks/${week}`;
const jobPath = (uid, week) => `${root(uid)}/jobs/${week}`;
const draftPath = (uid, week) => `${root(uid)}/drafts/${week}`;
const profilePath = (uid, week) => `${root(uid)}/completion/${week}`;
const photoPath = (uid, week, id) => `mealDrafts/${uid}/${week}/${id}`;

export const readSummaries = uid => listDocuments(`${root(uid)}/summaries`);
export const readReviews = uid => listDocuments(`${root(uid)}/weeks`);
export const readReview = (uid, week) => readDocument(reviewPath(uid, week));
export const readDraft = (uid, week) => readDocument(draftPath(uid, week));
export const readReviewJob = (uid, week) => readDocument(jobPath(uid, week));
export const readDraftPhoto = (uid, week, id) => readFile(photoPath(uid, week, id));

export function saveDraft(uid, draft, priorRevision, photos) {
  const uploads = photos.map(({ id, file }) => ({ path: photoPath(uid, draft.week, id), file }));
  return (async () => {
    try {
      await Promise.all(uploads.map(({ path, file }) => uploadFile(path, file)));
      const previous = await transact(async tx => {
        const path = draftPath(uid, draft.week);
        const [current, job] = await Promise.all([tx.read(path), tx.read(jobPath(uid, draft.week))]);
        if ((current?.revision ?? null) !== priorRevision || (job && job.state !== "failed")) {
          throw new Error("The draft changed or this week’s estimate is already under way.");
        }
        tx.set(path, draft);
        return current;
      });
      const retained = new Set(Object.values(draft.meals).flatMap(meal => meal.ids));
      const removed = previous ? Object.values(previous.meals).flatMap(meal => meal.ids).filter(id => !retained.has(id)) : [];
      await Promise.allSettled(removed.map(id => deleteFile(photoPath(uid, draft.week, id))));
    } catch (error) {
      await Promise.allSettled(uploads.map(({ path }) => deleteFile(path)));
      throw error;
    }
  })();
}

async function startJob(path, data) {
  const requestId = await transact(async tx => {
    const current = await tx.read(path);
    if (!jobCanRestart(current)) return current.requestId;
    tx.set(path, data);
    return data.requestId;
  });
  const result = await waitForDocument(path, job => job?.requestId === requestId && ["complete", "failed"].includes(job.state));
  if (result.state === "failed") throw new Error(result.error);
}

export function estimateDraft(uid, week, day, revision, planRevision) {
  return startJob(jobPath(uid, week), { uid, week, day, revision, planRevision, state: "queued", requestId: crypto.randomUUID() });
}

export function finishEstimate(uid, week, profile) {
  return startJob(profilePath(uid, week), { uid, week, profile, state: "queued", requestId: crypto.randomUUID() });
}

export async function pruneOldDrafts(uid, week) {
  const previous = await listDocuments(`${root(uid)}/drafts`, {
    filters: [["week", "<", week]], order: ["week", "asc"], limit: 2,
  });
  await Promise.allSettled(previous.map(async old => {
    const removed = await transact(async tx => {
      const path = draftPath(uid, old.week);
      const [current, job] = await Promise.all([tx.read(path), tx.read(jobPath(uid, old.week))]);
      if (current?.revision !== old.revision || ["queued", "running"].includes(job?.state)) return false;
      tx.delete(path);
      return true;
    });
    if (removed) await Promise.allSettled(Object.values(old.meals).flatMap(meal =>
      meal.ids.map(id => deleteFile(photoPath(uid, old.week, id)))));
  }));
}
