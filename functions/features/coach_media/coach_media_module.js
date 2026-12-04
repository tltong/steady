const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { readAccount } = require("../account/account_module.js");
const { readFile } = require("../../utils/firebase/crud.js");
const { runJob } = require("../../utils/firebase/job.js");
const { generateCoachPhoto, openAiKey } = require("../../utils/llm/llm_utils.js");
const { trainerPhotoPrompt, trainerPoses } = require("./domain/poses.js");
const { generation, generatedPath, allowGeneration, readPose, saveGeneratedPhoto, prepareSavedThumbnail, removeCoachMedia } =
  require("./infrastructure/media_repository.js");

const idPattern = /^[a-f0-9-]{36}$/;
function isMediaPath(path, uid, slot) {
  const prefix = `coaches/${uid}/${slot}/`;
  return typeof path === "string" && path.startsWith(prefix) && idPattern.test(path.slice(prefix.length));
}

function restoreThumbnail(uid, slot, path) {
  return prepareSavedThumbnail(uid, slot, path).catch(error => {
    console.warn("Couldn’t prepare the saved coach photo thumbnail", error.name);
  });
}

const generateCoachPose = onDocumentWritten({
  document: "coachMedia/{uid}/generations/{slot}",
  secrets: [openAiKey],
  timeoutSeconds: 150,
  memory: "512MiB",
  maxInstances: 3,
}, async event => {
  const { uid, slot } = event.params;
  const job = event.data?.after.data();
  if (slot === "profile-1") {
    if (job?.state === "thumbnail" && job.uid === uid && job.slot === slot && idPattern.test(job.requestId) &&
        job.requestId !== event.data.before.data()?.requestId && isMediaPath(job.path, uid, slot)) {
      await restoreThumbnail(uid, slot, job.path);
    }
    return;
  }
  if (!Object.hasOwn(trainerPoses, slot)) return;
  if (job?.state === "complete" && job.uid === uid && job.slot === slot && idPattern.test(job.requestId) &&
      idPattern.test(job.thumbnailRequestId) && job.thumbnailRequestId !== event.data.before.data()?.thumbnailRequestId) {
    await restoreThumbnail(uid, slot, generatedPath(uid, slot, job.requestId));
    return;
  }
  await runJob(event, generation(uid, slot), async job => {
    if (job.uid !== uid || job.slot !== slot || !idPattern.test(job.requestId)) throw new Error("Invalid pose request.");
    const referenceSlot = job.referenceSlot ?? "reference";
    if (!["profile-1", "reference"].includes(referenceSlot)) throw new Error("Invalid reference photo slot.");
    const [account, uploaded, saved] = await Promise.all([readAccount(uid), readPose(uid, referenceSlot), readPose(uid, slot)]);
    if (!account?.trainer || saved || !isMediaPath(uploaded?.path, uid, referenceSlot)) {
      throw new Error("The coach reference is unavailable or the pose is already saved.");
    }
    const image = await readFile(uploaded.path, 5 * 1024 * 1024);
    if (!["image/jpeg", "image/png", "image/webp"].includes(image.type)) throw new Error("Invalid reference photo.");
    if (!await allowGeneration(uid)) throw new Error("Too many photo attempts.");
    const result = await generateCoachPhoto(image, trainerPhotoPrompt(slot));
    await saveGeneratedPhoto(uid, slot, job.requestId, result);
  }, () => "Couldn’t generate this photo. Check your reference or upload a photo for this occasion.");
});

module.exports = { generateCoachPose, removeCoachMedia };
