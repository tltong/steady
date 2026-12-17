import { jobCanRestart } from "../../utils/firebase/crud.js";
import { requireAccount } from "../account/account_module.js";
import { readCoachLink } from "../coach_links/coach_links_module.js";
import {
  changeDraft, deleteReview, estimateDraft, finishEstimate, observeEstimate, pruneOldDrafts, readDraft, readDraftPhoto, readReportPhotos, readReview, readReviewJob,
  readReviews, readSummaries, saveDraft, readCoachComment, writeCoachComment,
} from "./infrastructure/review_repository.js?v=coach-reviews-1";
import { coachCommentLimit, normalizeCoachComment, reportWeek } from "./domain/coach_comments.js";
export { readFullReportPhoto } from "./infrastructure/report_photo_gateway.js";
export { submittedReviewHistory } from "./domain/coach_comments.js";
export { coachCommentSection } from "./components/coach_comment.js?v=coach-reviews-1";

const mealNames = ["breakfast", "lunch", "dinner", "snacks"];
const imageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

export { beforePlanReview } from "./domain/review_access.js";
export const readCalorieReviews = readSummaries;
export const currentCalorieComparison = comparison => comparison?.version === 2 ? comparison : null;

async function commentScope(week, student) {
  const account = await requireAccount();
  if (!reportWeek(week)) throw new Error("Choose a saved calorie review.");
  if (student === undefined && !account.trainer) return { account, uid: account.id };
  if (!account.trainer || typeof student !== "string" || !student || student.includes("/") ||
      (await readCoachLink(student))?.trainerId !== account.id) {
    throw Object.assign(new Error("You don’t have access to that calorie review."), { status: 403 });
  }
  return { account, uid: student };
}

export async function loadReportCoachComment(week, student) {
  const { account, uid } = await commentScope(week, student);
  const comment = await readCoachComment(uid, week);
  return { text: comment?.text ?? "", editable: account.trainer && (!comment || comment.coachId === account.id) };
}

export async function saveReportCoachComment(week, student, input) {
  const { account, uid } = await commentScope(week, student);
  if (!account.trainer) throw Object.assign(new Error("Only the assigned coach can comment."), { status: 403 });
  const text = normalizeCoachComment(input);
  await writeCoachComment(uid, week, { coachId: account.id, text });
  return text;
}

export { coachCommentLimit };

export async function observeCalorieReview(week, receive, onError) {
  const account = await requireAccount();
  if (account.trainer || !/^\d{4}-\d{2}-\d{2}$/.test(week)) throw new Error("Couldn’t open your calorie review.");
  return observeEstimate(account.id, week, receive, onError);
}

function savedComparisonProfile(reviews, weights) {
  const latest = reviews.filter(row => row.profile).sort((a, b) => b.profileSavedAt - a.profileSavedAt)[0];
  const measured = weights.findLast(row => row.period !== "start") ?? weights.find(row => row.period === "start");
  const profile = { ...latest?.profile };
  if (measured && (!latest || measured.updatedAt > latest.profileSavedAt)) profile.weight = measured.grams / 1000;
  return profile;
}

export async function draftPhoto(id, week) {
  const account = await requireAccount();
  return readDraftPhoto(account.id, week, id);
}

export async function mealReviewPhotos(week, estimateId) {
  const account = await requireAccount();
  if (account.trainer || !/^\d{4}-\d{2}-\d{2}$/.test(week) || typeof estimateId !== "string") {
    throw new Error("Couldn’t open your meal photos.");
  }
  const photos = await readReportPhotos(account.id, week);
  return photos?.estimateId === estimateId ? photos : { meals: {} };
}

async function saveReviewDraft(uid, form, week, days) {
  const data = JSON.parse(form.get("draft"));
  if (!days.includes(data.day) || typeof data.note !== "string" || data.note.length > 900) {
    throw new Error("Choose a day that has already arrived this week and check your notes.");
  }
  const existing = await readDraft(uid, week);
  if ((existing?.revision ?? null) !== data.revision) {
    throw new Error("The draft changed. Reopen the review and try again.");
  }
  const uploads = [];
  const meals = {};
  for (const meal of mealNames) {
    const selection = data.meals[meal];
    const files = form.getAll(meal);
    if (!Array.isArray(selection.ids) || selection.ids.length + files.length > 3 ||
        (selection.skipped && (selection.ids.length || files.length)) ||
        new Set(selection.ids).size !== selection.ids.length ||
        selection.ids.some(id => !existing?.meals[meal].ids.includes(id)) ||
        String(selection.note ?? "").length > 900) {
      throw new Error("Keep up to three photos per meal, or mark it as skipped.");
    }
    const ids = [...selection.ids];
    for (const file of files) {
      if (!(file instanceof File) || file.size < 16 || file.size > 600000 || !imageTypes.has(file.type)) {
        throw new Error("Use JPG, PNG or WebP photos.");
      }
      const id = crypto.randomUUID();
      ids.push(id);
      uploads.push({ id, file });
    }
    meals[meal] = { ids, skipped: Boolean(selection.skipped), note: String(selection.note ?? "").trim() };
  }
  const draft = { week, day: data.day, note: data.note.trim(), meals, revision: crypto.randomUUID() };
  await saveDraft(uid, draft, data.revision, uploads);
  return { draft };
}

async function saveSkippedMeal(uid, week, days, { meal, skipped, note, revision }) {
  if (!mealNames.includes(meal) || typeof skipped !== "boolean" || typeof note !== "string" || note.length > 900) {
    throw new Error("Check your meal selection and note.");
  }
  const nextRevision = crypto.randomUUID();
  const { draft } = await changeDraft(uid, week, revision, current => {
    const group = current?.meals[meal];
    if (!group || !days.includes(current.day) || group.ids.length) {
      throw new Error("Choose an eligible meal without photos.");
    }
    return {
      ...current, revision: nextRevision,
      meals: { ...current.meals, [meal]: { ...group, skipped, note: note.trim() } },
    };
  });
  return { draft };
}

export async function calorieReview(calendar, body, editingDraft, { loadDiet, loadWeights }) {
  const account = await requireAccount();
  const uid = account.id;
  const week = calendar.monday;
  if (!editingDraft && body?.action === "delete-review") {
    if (!account.admin || account.trainer) {
      throw Object.assign(new Error("Only an administrator can delete their calorie review."), { status: 403 });
    }
    if (body.week !== week || (body.estimateId !== null &&
        (typeof body.estimateId !== "string" || !/^[a-f0-9-]{36}$/.test(body.estimateId)))) {
      throw new Error("Choose this week’s calorie review.");
    }
    await deleteReview(uid, week, body.estimateId);
    return { review: null };
  }
  if (!account.trainer && !editingDraft && body && !["estimate", "open-review", "skip-meal"].includes(body.action)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.week) || body.week > week) throw new Error("Choose a saved calorie review.");
    const previous = await readReview(uid, body.week);
    if (!previous?.estimate) throw new Error("Estimate your meals first.");
    if (body.action === "report") return { review: previous };
    if (body.action === "profile") {
      if (previous.profile) return { profile: previous.profile };
      const [reviews, weights] = await Promise.all([readReviews(uid), loadWeights()]);
      return { profile: savedComparisonProfile(reviews, weights) };
    }
    if (body.action !== undefined) throw new Error("Choose a calorie review action.");
    if (body.profile !== null && (!body.profile || typeof body.profile !== "object" || Array.isArray(body.profile))) {
      throw new Error("Enter your birth year, height, weight, sex and activity level to compare your calories.");
    }
    if (body.profile !== null && previous.estimate.coverage) throw new Error("A calorie comparison needs a complete meal estimate.");
    if (!currentCalorieComparison(previous.comparison) && (!previous.finished || body.profile !== null)) {
      await finishEstimate(uid, body.week, body.profile);
    }
    return { review: await readReview(uid, body.week) };
  }
  if (account.trainer) {
    throw Object.assign(new Error("Sign in to your member account to use calorie review."), { status: 403 });
  }
  const opening = !editingDraft && body?.action === "open-review";
  const skipping = !editingDraft && body?.action === "skip-meal";
  const [diet, draftState] = await Promise.all([
    account.admin ? null : loadDiet(uid, { draftOnly: skipping }),
    opening ? Promise.all([readDraft(uid, week), readReview(uid, week), readReviewJob(uid, week)]) : null,
  ]);
  if (!account.admin && !diet) {
    throw Object.assign(new Error("Calorie review is not available for this diet plan right now."), { status: 403 });
  }
  const days = account.admin ? calendar.days.filter(day => day <= calendar.today)
    : diet.days;
  if (editingDraft) return saveReviewDraft(uid, body, week, days);
  if (skipping) return saveSkippedMeal(uid, week, days, body);
  if (opening) {
    const [draft, review, job] = draftState;
    void pruneOldDrafts(uid, week).catch(() => undefined);
    return {
      days, available: true, review: review ?? null, draft: review?.estimate ? null : draft ?? null,
      pending: !jobCanRestart(job) && ["queued", "running"].includes(job.state),
    };
  }
  if (body?.action === "estimate") {
    const [current, review] = await Promise.all([readDraft(uid, week), readReview(uid, week)]);
    if (review?.estimate) return { review };
    if (!current || current.revision !== body.revision || !days.includes(current.day)) {
      throw new Error("The draft changed. Reopen the review and try again.");
    }
    const meals = Object.values(current.meals);
    if (meals.some(meal => !meal.skipped && !meal.ids.length) || !meals.some(meal => meal.ids.length)) {
      throw new Error("Add at least one photo and mark meals without photos as skipped.");
    }
    await estimateDraft(uid, week, current.day, current.revision, account.admin ? null : diet.revision);
    return { review: await readReview(uid, week) };
  }
  void pruneOldDrafts(uid, week).catch(() => undefined);
  const [draft, all, job, link, weights] = await Promise.all([
    readDraft(uid, week), readReviews(uid), readReviewJob(uid, week), readCoachLink(uid), loadWeights(),
  ]);
  const review = all.find(row => row.week === week) ?? null;
  const profile = savedComparisonProfile(all, weights);
  return {
    days, available: true, profile, review, draft: review?.estimate ? null : draft ?? null,
    pending: !jobCanRestart(job) && ["queued", "running"].includes(job.state), team: link ? null : account.coachTeam,
  };
}

export { calorieReviewComments, calorieReviewWizard, comparisonLabel, kcal } from "./components/calorie_review.js?v=pre-plan-review-1";
