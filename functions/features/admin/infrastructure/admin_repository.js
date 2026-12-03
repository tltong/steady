const { transact } = require("../../../utils/firebase/crud.js");

const removalPath = id => `adminRemovalRequests/${id}`;

function completeRemoval(id) {
  return transact(async tx => {
    const path = removalPath(id);
    const job = await tx.read(path);
    if (job?.state === "running") tx.set(path, { ...job, state: "complete" });
  });
}

module.exports = { completeRemoval, removalPath };
