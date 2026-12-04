const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { readAccount } = require("../account/account_module.js");
const { readFile } = require("../../utils/firebase/crud.js");
const { runJob } = require("../../utils/firebase/job.js");
const { generateCoachPhoto, openAiKey } = require("../../utils/llm/llm_utils.js");
const { trainerPhotoPrompt, trainerPoses } = require("./domain/poses.js");
const { generation, allowGeneration, reference, readPose, saveGeneratedPhoto, prepareSavedThumbnail, removeCoachMedia } =
  require("./infrastructure/media_repository.js");

const idPattern = /^[a-f0-9-]{36}$/;
const generateCoachPose = onDocumentWritten({
  document: "coachMedia/{uid}/generations/{slot}",
  secrets: [openAiKey],
  timeoutSeconds: 150,
  memory: "512MiB",
  maxInstances: 3,
}, async event => {
  const { uid, slot } = event.params;
  if (!Object.hasOwn(trainerPoses, slot)) return;
  const job = event.data?.after.data();
  if (job?.state === "complete" && job.uid === uid && job.slot === slot && idPattern.test(job.requestId) &&
      idPattern.test(job.thumbnailRequestId) && job.thumbnailRequestId !== event.data.before.data()?.thumbnailRequestId) {
    await prepareSavedThumbnail(uid, slot, job).catch(error => {
      console.warn("Couldn’t prepare the saved coach photo thumbnail", error.name);
    });
    return;
  }
  await runJob(event, generation(uid, slot), async job => {
    if (job.uid !== uid || job.slot !== slot || !idPattern.test(job.requestId)) throw new Error("Invalid pose request.");
    const [account, uploaded, saved] = await Promise.all([readAccount(uid), reference(uid), readPose(uid, slot)]);
    if (!account?.trainer || !uploaded || saved || !uploaded.path.startsWith(`coaches/${uid}/reference/`)) {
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
