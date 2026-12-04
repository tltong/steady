const sharp = require("sharp");
const { readDocument, transact, deleteFile, readFile, writeFile, removeTree, removeFiles } = require("../../../utils/firebase/crud.js");

const { takeQuota } = require("../../../utils/firebase/job.js");

const mediaRecord = (uid, slot) => `coachMedia/${uid}/files/${slot}`;
const generation = (uid, slot) => `coachMedia/${uid}/generations/${slot}`;
const reference = uid => readDocument(mediaRecord(uid, "reference"));
const allowGeneration = uid => takeQuota(`coachMedia/${uid}/limits/generate`, 12);
const readPose = (uid, slot) => readDocument(mediaRecord(uid, slot));
const generatedPath = (uid, slot, requestId) => `coaches/${uid}/${slot}/${requestId}`;

async function makeThumbnail(bytes) {
  const thumbnail = await sharp(bytes, { limitInputPixels: 20_000_000 })
    .rotate()
    .resize({ width: 640, height: 480, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer();
  if (thumbnail.length > 400_000) throw new Error("The photo thumbnail is too large.");
  return thumbnail;
}

async function saveGeneratedPhoto(uid, slot, requestId, output) {
  const path = generatedPath(uid, slot, requestId);
  const thumbnail = await makeThumbnail(output).catch(error => {
    console.warn("Couldn’t prepare the coach photo thumbnail", error.name);
    return null;
  });
  await writeFile(path, output, "image/webp");
  let retained = false;
  try {
    retained = await transact(async tx => {
      const [job, current] = await Promise.all([tx.read(generation(uid, slot)), tx.read(mediaRecord(uid, slot))]);
      if (job?.requestId !== requestId || job.state !== "running") return false;
      if (!current) tx.set(mediaRecord(uid, slot), { slot, path, ...(thumbnail ? { thumbnail } : {}) });
      tx.set(generation(uid, slot), { ...job, state: "complete" });
      return !current;
    });
  } finally {
    if (!retained) await deleteFile(path).catch(() => undefined);
  }
}

async function prepareSavedThumbnail(uid, slot, job) {
  const path = generatedPath(uid, slot, job.requestId);
  const current = await readPose(uid, slot);
  if (current?.path !== path || current.thumbnail) return;
  const { bytes } = await readFile(path, 5 * 1024 * 1024);
  const thumbnail = await makeThumbnail(bytes);
  await transact(async tx => {
    const record = await tx.read(mediaRecord(uid, slot));
    if (record?.path === path && !record.thumbnail) tx.set(mediaRecord(uid, slot), { thumbnail }, true);
  });
}

async function removeCoachMedia(uid) {
  await Promise.all([removeTree(`coachMedia/${uid}`), removeFiles(`coaches/${uid}/`)]);
}

module.exports = { generation, allowGeneration, reference, readPose, saveGeneratedPhoto, prepareSavedThumbnail, removeCoachMedia };
