import { jobCanRestart, listDocuments, observeDocument, readDocument, transact, waitForDocument, writeDocument } from "../../../utils/firebase/crud.js?v=meal-photos-1";
import { deleteFile, readFile, uploadFile } from "../../../utils/firebase/storage.js?v=meal-photos-1";

const root = uid => `calorieReviews/${uid}`;
const reviewPath = (uid, week) => `${root(uid)}/weeks/${week}`;
const coachCommentPath = (uid, week) => `${root(uid)}/coachComments/${week}`;
const summaryPath = (uid, week) => `${root(uid)}/summaries/${week}`;
const reportPhotosPath = (uid, week) => `${root(uid)}/reportPhotos/${week}`;
const jobPath = (uid, week) => `${root(uid)}/jobs/${week}`;
const draftPath = (uid, week) => `${root(uid)}/drafts/${week}`;
const profilePath = (uid, week) => `${root(uid)}/completion/${week}`;
const photoPath = (uid, week, id) => `mealDrafts/${uid}/${week}/${id}`;

export const readCoachComment = (uid, week) => readDocument(coachCommentPath(uid, week));
export const writeCoachComment = (uid, week, comment) => writeDocument(coachCommentPath(uid, week), comment);
export const readSummaries = uid => listDocuments(`${root(uid)}/summaries`);
export const readReviews = uid => listDocuments(`${root(uid)}/weeks`);
export const readReview = (uid, week) => readDocument(reviewPath(uid, week));
export const readReportPhotos = (uid, week) => readDocument(reportPhotosPath(uid, week));
export const readDraft = (uid, week) => readDocument(draftPath(uid, week));
export const readReviewJob = (uid, week) => readDocument(jobPath(uid, week));
// Meal uploads are already limited to 600 KB by Storage rules.
export const readDraftPhoto = (uid, week, id) => readFile(photoPath(uid, week, id), { withoutRange: true });

export function deleteReview(uid, week, estimateId) {
  return transact(async tx => {
    const path = reviewPath(uid, week);
    const current = await tx.read(path);
    if (!current) return;
    if ((current.estimateId ?? null) !== estimateId) {
      throw Object.assign(new Error("This report changed. Reopen it before deleting."), { status: 409 });
    }
    if (current.estimate?.coverage) {
      throw Object.assign(new Error("This week’s review is complete. You can run a new review next week."), { status: 409 });
    }
    const comment = await tx.read(coachCommentPath(uid, week));
    tx.delete(path);
    if (comment) tx.delete(coachCommentPath(uid, week));
    tx.delete(summaryPath(uid, week));
    tx.delete(jobPath(uid, week));
    tx.delete(profilePath(uid, week));
    if (current.hasMealPhotos) tx.delete(reportPhotosPath(uid, week));
  });
}

export async function observeEstimate(uid, week, receive, onError) {
  let version = 0;
  let expiry;
  const stop = await observeDocument(jobPath(uid, week), async job => {
    const request = ++version;
    clearTimeout(expiry);
    try {
      if (!job || job.state === "complete") {
        const review = await readReview(uid, week);
        if (request === version) receive({ review });
        return;
      }
      const pending = !jobCanRestart(job) && ["queued", "running"].includes(job.state);
      receive({ pending, error: job.error });
      if (pending && job.state === "running") {
        expiry = setTimeout(() => receive({ error: "The estimate stopped responding. Your meal photos are saved. Try again." }),
          Math.max(0, job.startedAt + 6 * 60_000 - Date.now()));
      }
    } catch (error) {
      if (request === version) onError(error);
    }
  }, onError);
  return () => {
    version += 1;
    clearTimeout(expiry);
    stop();
  };
}

export function changeDraft(uid, week, priorRevision, update) {
  return transact(async tx => {
    const path = draftPath(uid, week);
    const [current, job] = await Promise.all([tx.read(path), tx.read(jobPath(uid, week))]);
    if ((current?.revision ?? null) !== priorRevision || (job && job.state !== "failed")) {
      throw Object.assign(new Error("The draft changed or this week’s estimate is already under way."), { status: 409 });
    }
    const draft = update(current);
    tx.set(path, draft);
    return { current, draft };
  });
}

export function saveDraft(uid, draft, priorRevision, photos) {
  const uploads = photos.map(({ id, file }) => ({ path: photoPath(uid, draft.week, id), file }));
  return (async () => {
    try {
      const results = await Promise.allSettled(uploads.map(({ path, file }) => uploadFile(path, file)));
      const failed = results.find(result => result.status === "rejected");
      if (failed) throw failed.reason;
      const { current: previous } = await changeDraft(uid, draft.week, priorRevision, () => draft);
      const retained = new Set(Object.values(draft.meals).flatMap(meal => meal.ids));
      const removed = previous ? Object.values(previous.meals).flatMap(meal => meal.ids).filter(id => !retained.has(id)) : [];
      await Promise.allSettled(removed.map(id => deleteFile(photoPath(uid, draft.week, id))));
    } catch (error) {
      await Promise.allSettled(uploads.map(({ path }) => deleteFile(path)));
      throw error;
    }
  })();
}

async function startJob(path, data, compareSavedReview = false) {
  const requestId = await transact(async tx => {
    const current = await tx.read(path);
    if (!jobCanRestart(current) && !(compareSavedReview && current.state === "complete")) return current.requestId;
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
  return startJob(profilePath(uid, week), { uid, week, profile, state: "queued", requestId: crypto.randomUUID() }, profile !== null);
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
