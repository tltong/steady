const { transact } = require("./crud.js");

async function reserveJob(path, requestId) {
  return transact(async transaction => {
    const record = await transaction.read(path);
    if (!record || record.requestId !== requestId || record.state !== "queued") return null;
    transaction.set(path, { ...record, state: "running", startedAt: Date.now() });
    return record;
  });
}

async function failJob(path, requestId, error) {
  await transact(async transaction => {
    const record = await transaction.read(path);
    if (record?.requestId === requestId && record.state === "running") {
      transaction.set(path, { ...record, state: "failed", error });
    }
  });
}

async function takeQuota(path, limit) {
  const now = Date.now();
  return transact(async tx => {
    const prior = await tx.read(path);
    const attempts = prior?.reset > now ? prior.attempts : 0;
    if (attempts >= limit) return false;
    tx.set(path, { attempts: attempts + 1, reset: attempts ? prior.reset : now + 15 * 60_000 });
    return true;
  });
}

async function runJob(event, path, handler, publicError) {
  const submitted = event.data?.after.data();
  if (submitted?.state !== "queued" || typeof submitted.requestId !== "string") return;
  const job = await reserveJob(path, submitted.requestId);
  if (!job) return;
  try {
    await handler(job);
  } catch (error) {
    console.error("Steady background job failed", error instanceof Error ? error.name : "Error");
    await failJob(path, job.requestId, publicError(error));
  }
}

module.exports = { runJob, takeQuota };
