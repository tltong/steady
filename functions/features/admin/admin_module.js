const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { deleteUser, getUser, lockUser } = require("../../utils/firebase/auth.js");
const { runJob } = require("../../utils/firebase/job.js");
const { blockProfileCreation, readAccount, removeProfile } = require("../account/account_module.js");
const { removeCalorieReviews } = require("../calorie_review/calorie_review_module.js");
const { removeCoachLinks } = require("../coach_links/coach_links_module.js");
const { removeCoachMedia } = require("../coach_media/coach_media_module.js");
const { removeCoachMessages } = require("../coach_messages/coach_messages_module.js");
const { removeCoachLibrary } = require("../coaches/coaches_module.js");
const { removeProgramme } = require("../programme/programme_module.js");
const { completeRemoval, removalPath } = require("./infrastructure/admin_repository.js");

const removeSteadyAccount = onDocumentCreated({
  document: "adminRemovalRequests/{id}", timeoutSeconds: 180, maxInstances: 2,
}, async event => {
  const { id } = event.params;
  await runJob({ data: { after: event.data } }, removalPath(id), async job => {
    const { uid } = job;
    if (job.requestId !== id || uid === job.actor || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
      throw new Error("Invalid account deletion request.");
    }
    const [actor, target, profile] = await Promise.all([getUser(job.actor), getUser(uid), readAccount(uid)]);
    if (!actor || actor.disabled || actor.customClaims?.steadyAdmin !== true ||
        target?.customClaims?.steadyAdmin === true || profile?.username === "tltong2" ||
        target?.email === "tltong2@accounts.steady-da7ef.web.app") {
      throw new Error("Account deletion is unavailable.");
    }
    await lockUser(uid);
    await blockProfileCreation(uid);
    await removeCoachLinks(uid);
    await Promise.all([
      removeProgramme(uid), removeCoachLibrary(uid), removeCoachMedia(uid),
      removeCalorieReviews(uid), removeCoachMessages(uid),
    ]);
    await removeProfile(uid);
    await deleteUser(uid);
    await completeRemoval(id);
  }, () => "Couldn’t complete this removal. Reopen the account and try again.");
});

module.exports = { removeSteadyAccount };
