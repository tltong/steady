const { onCall } = require("firebase-functions/v2/https");
const { reportPhotoReader } = require("./application/report_photo.js");
const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { readAccount } = require("../account/account_module.js");
const { readProgramme } = require("../programme/programme_module.js");
const { getUser } = require("../../utils/firebase/auth.js");
const { runJob } = require("../../utils/firebase/job.js");
const { estimateCalories, MealEstimateError, openAiKey } = require("../../utils/llm/llm_utils.js");
const { calorieProfile, compareCalories, comparisonVersion } = require("./domain/calorie_profile.js");
const { firstBytesMatch, meals, validDraft } = require("./domain/photos.js");
const { memberEstimateAllowed } = require("./domain/estimate_eligibility.js");
const { prepareMealPhotoPreviews } = require("./infrastructure/meal_photo_previews.js");
const {
  estimateQueue, finishQueue, readDraft, readPhoto, readReportPhotos, readEstimate, allowEstimate, saveEstimate, finishReview, removeCalorieReviews, deletePhotos,
} = require("./infrastructure/review_repository.js");

const formatDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit" });

function todayInMalaysia() {
  const parts = Object.fromEntries(formatDate.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function isWeekDay(week, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const monday = new Date(week + "T00:00:00Z");
  const date = new Date(day + "T00:00:00Z");
  return monday.getUTCDay() === 1 && date >= monday && date - monday < 7 * 86_400_000;
}

async function eligibleForEstimate(uid, job) {
  if (job.planRevision === null) {
    const user = await getUser(uid).catch(error => {
      console.warn("Calorie estimate admin lookup failed", { permissionDenied: error.code === "auth/insufficient-permission" });
      throw new MealEstimateError("The estimate service couldn’t check your admin access. Your meal photos are saved.");
    });
    return user?.customClaims?.steadyAdmin === true && !user.disabled;
  }
  const diet = (await readProgramme(uid))?.diet;
  return memberEstimateAllowed(diet, job);
}

async function loadGroups(uid, week, draft) {
  return Promise.all(meals.map(async meal => {
    const { ids, note } = draft.meals[meal];
    const photos = await Promise.all(ids.map(async id => {
      const { bytes, type } = await readPhoto(uid, week, id).catch(error => {
        if (Number(error.code) === 404) throw new MealEstimateError(`A saved ${meal} photo is missing. Remove it and upload a replacement.`);
        console.warn("Calorie estimate storage read failed", { permissionDenied: Number(error.code) === 403 });
        throw new MealEstimateError(`The service couldn’t load a saved ${meal} photo. Try again.`);
      });
      if (!firstBytesMatch(bytes, type)) {
        throw new MealEstimateError(`A saved ${meal} photo couldn’t be read. Remove it and upload a replacement.`);
      }
      return new File([bytes], meal, { type });
    }));
    return { meal, note, photos, ids };
  }));
}

const estimateMealPhotos = onDocumentWritten({
  document: "calorieReviews/{uid}/jobs/{week}",
  secrets: [openAiKey],
  timeoutSeconds: 120,
  memory: "512MiB",
  maxInstances: 4,
}, async event => {
  const { uid, week } = event.params;
  const previous = event.data?.before.data();
  if (!event.data?.after.exists && previous?.state === "complete" && previous.photoIds?.length) {
    await deletePhotos(uid, week, previous.photoIds);
    return;
  }
  await runJob(event, estimateQueue(uid, week), async job => {
    const [account, eligible, draft, prior] = await Promise.all([
      readAccount(uid), eligibleForEstimate(uid, job), readDraft(uid, week), readEstimate(uid, week),
    ]);
    const today = todayInMalaysia();
    if (job.uid !== uid || job.week !== week || !account || account.trainer || !eligible ||
        !validDraft(draft) || draft.revision !== job.revision ||
        draft.day !== job.day || !isWeekDay(week, today) || !isWeekDay(week, job.day) ||
        job.day > today || prior) {
      console.warn("Calorie estimate eligibility failed", { standalone: job.planRevision === null, eligible: Boolean(eligible) });
      throw new MealEstimateError("This review is no longer current. Reopen the weekly review and check the date and meals.");
    }
    if (!await allowEstimate(uid)) throw new MealEstimateError("Too many estimates. Try again in a few minutes.");
    const groups = await loadGroups(uid, week, draft);
    const estimate = await estimateCalories(groups, draft.note);
    const mealPhotos = await prepareMealPhotoPreviews(groups);
    await saveEstimate(uid, week, job, draft, estimate, mealPhotos);
  }, error => error instanceof MealEstimateError ? error.message : "The photos couldn’t be estimated right now. Please try again.");
});

const finishMealReview = onDocumentWritten({
  document: "calorieReviews/{uid}/completion/{week}",
  maxInstances: 4,
}, async event => {
  const { uid, week } = event.params;
  await runJob(event, finishQueue(uid, week), async job => {
    const review = await readEstimate(uid, week);
    if (job.uid !== uid || job.week !== week || !review?.estimate) throw new Error("Review unavailable.");
    if (job.profile === null || review.comparison?.version === comparisonVersion) {
      await finishReview(uid, week, job.requestId, {});
      return;
    }
    if (review.estimate.coverage) throw new MealEstimateError("A calorie comparison needs a complete meal estimate.");
    const year = Number(review.day.slice(0, 4));
    const parsed = calorieProfile(year).safeParse(job.profile);
    if (!parsed.success) throw new MealEstimateError("Enter your birth year, height, weight, sex and activity level to compare your calories.");
    const comparison = compareCalories(review.estimate, parsed.data, year);
    if (!comparison) throw new MealEstimateError("Please double-check your height, weight and birth year.");
    await finishReview(uid, week, job.requestId, { comparison, profile: parsed.data, profileSavedAt: Date.now() });
  }, error => error instanceof MealEstimateError ? error.message : "Couldn’t save your calorie review. Please try again.");
});

const readOwnedReportPhoto = reportPhotoReader({ readReportPhotos, readPhoto });
const readSteadyMealPhoto = onCall({
  region: "us-central1", cors: false, maxInstances: 4, timeoutSeconds: 10,
}, request => {
  request.rawRequest.res?.set("Cache-Control", "private, no-store");
  return readOwnedReportPhoto(request);
});

module.exports = { estimateMealPhotos, finishMealReview, removeCalorieReviews, readSteadyMealPhoto };
