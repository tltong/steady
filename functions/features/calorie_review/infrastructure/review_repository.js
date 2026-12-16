const { readDocument, transact, readFile, deleteFile, removeTree, removeFiles } = require("../../../utils/firebase/crud.js");

const { takeQuota } = require("../../../utils/firebase/job.js");

const root = uid => `calorieReviews/${uid}`;
const review = (uid, week) => `${root(uid)}/weeks/${week}`;
const summary = (uid, week) => `${root(uid)}/summaries/${week}`;
const reportPhotos = (uid, week) => `${root(uid)}/reportPhotos/${week}`;
const estimateQueue = (uid, week) => `${root(uid)}/jobs/${week}`;
const finishQueue = (uid, week) => `${root(uid)}/completion/${week}`;
const draftPath = (uid, week) => `${root(uid)}/drafts/${week}`;
const photoPath = (uid, week, id) => `mealDrafts/${uid}/${week}/${id}`;

const readReportPhotos = (uid, week) => readDocument(reportPhotos(uid, week));
const readDraft = (uid, week) => readDocument(draftPath(uid, week));
const readEstimate = (uid, week) => readDocument(review(uid, week));
const readPhoto = (uid, week, id) => readFile(photoPath(uid, week, id), 600_000);

const allowEstimate = uid => takeQuota(`${root(uid)}/limits/estimate`, 6);
const deletePhotos = (uid, week, ids) => Promise.all(ids.map(id => deleteFile(photoPath(uid, week, id))));

function summaryOf({ week, day, estimate, comparison }) {
  const { calories, low, high, calorieComment, nutritionComment, coverage } = estimate;
  return { week, day, estimate: { calories, low, high, calorieComment, nutritionComment, ...(coverage ? { coverage } : {}) }, comparison };
}

async function saveEstimate(uid, week, job, draft, estimate, mealPhotos) {
  const hasMealPhotos = Object.keys(mealPhotos).length > 0;
  const meals = Object.fromEntries(Object.entries(mealPhotos).map(([meal, photos]) => [meal, photos.map(photo => photo.thumbnail)]));
  const originalIds = Object.fromEntries(Object.entries(mealPhotos).map(([meal, photos]) => [meal, photos.map(photo => photo.id)]));
  const photoIds = [...new Set(Object.values(originalIds).flat())];
  const saved = await transact(async tx => {
    const [current, currentDraft, previous] = await Promise.all([
      tx.read(estimateQueue(uid, week)), tx.read(draftPath(uid, week)), tx.read(review(uid, week)),
    ]);
    if (current?.requestId !== job.requestId || current.state !== "running" || previous || currentDraft?.revision !== draft.revision) return false;
    const record = { week, day: draft.day, estimateId: job.requestId, estimate, hasMealPhotos,
      finished: Boolean(estimate.coverage), comparison: null };
    tx.set(review(uid, week), record);
    tx.set(summary(uid, week), summaryOf(record));
    if (hasMealPhotos) tx.set(reportPhotos(uid, week), { estimateId: job.requestId, meals, originalIds });
    tx.set(estimateQueue(uid, week), { ...current, state: "complete", photoIds });
    tx.delete(draftPath(uid, week));
    return true;
  });
  if (!saved) throw new Error("Calorie review was changed.");
  const unretained = Object.values(draft.meals).flatMap(group => group.ids).filter(id => !photoIds.includes(id));
  await Promise.allSettled(unretained.map(id => deleteFile(photoPath(uid, week, id))));
}

async function finishReview(uid, week, requestId, details) {
  await transact(async tx => {
    const [job, current] = await Promise.all([tx.read(finishQueue(uid, week)), tx.read(review(uid, week))]);
    if (job?.requestId !== requestId || job.state !== "running" || !current?.estimate) throw new Error("Review unavailable.");
    if (!current.finished || (details.comparison && current.comparison?.version !== details.comparison.version)) {
      const record = { ...current, ...details, finished: true };
      tx.set(review(uid, week), record);
      tx.set(summary(uid, week), summaryOf(record));
    }
    tx.set(finishQueue(uid, week), { ...job, state: "complete" });
  });
}

async function removeCalorieReviews(uid) {
  await Promise.all([removeTree(root(uid)), removeFiles(`mealDrafts/${uid}/`)]);
}

module.exports = { removeCalorieReviews, estimateQueue, finishQueue, readDraft, readPhoto, readReportPhotos, readEstimate, allowEstimate, saveEstimate, finishReview, deletePhotos };
