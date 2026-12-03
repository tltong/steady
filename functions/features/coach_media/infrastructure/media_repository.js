const { readDocument, transact, deleteFile, writeFile, removeTree, removeFiles } = require("../../../utils/firebase/crud.js");

const { takeQuota } = require("../../../utils/firebase/job.js");

const mediaRecord = (uid, slot) => `coachMedia/${uid}/files/${slot}`;
const generation = (uid, slot) => `coachMedia/${uid}/generations/${slot}`;
const reference = uid => readDocument(mediaRecord(uid, "reference"));
const allowGeneration = uid => takeQuota(`coachMedia/${uid}/limits/generate`, 12);
const readPose = (uid, slot) => readDocument(mediaRecord(uid, slot));

async function saveGeneratedPhoto(uid, slot, requestId, output) {
  const path = `coaches/${uid}/${slot}/${requestId}`;
  await writeFile(path, output, "image/webp");
  let retained = false;
  try {
    retained = await transact(async tx => {
      const [job, current] = await Promise.all([tx.read(generation(uid, slot)), tx.read(mediaRecord(uid, slot))]);
      if (job?.requestId !== requestId || job.state !== "running") return false;
      if (!current) tx.set(mediaRecord(uid, slot), { slot, path });
      tx.set(generation(uid, slot), { ...job, state: "complete" });
      return !current;
    });
  } finally {
    if (!retained) await deleteFile(path).catch(() => undefined);
  }
}

async function removeCoachMedia(uid) {
  await Promise.all([removeTree(`coachMedia/${uid}`), removeFiles(`coaches/${uid}/`)]);
}

module.exports = { generation, allowGeneration, reference, readPose, saveGeneratedPhoto, removeCoachMedia };
