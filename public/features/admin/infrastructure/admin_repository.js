import { writeDocument, waitForDocument } from "../../../utils/firebase/crud.js";

export async function removeAccount(actor, uid) {
  const id = crypto.randomUUID();
  const path = `adminRemovalRequests/${id}`;
  await writeDocument(path, { actor, uid, requestId: id, state: "queued" });
  const job = await waitForDocument(path, data => ["complete", "failed"].includes(data?.state));
  if (job.state !== "complete") throw new Error(job.error || "Couldn’t remove the account.");
}
