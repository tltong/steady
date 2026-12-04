const { readDocument, removeTree, transact } = require("../../../utils/firebase/crud.js");

const readAccount = uid => readDocument(`profiles/${uid}`);

const removeProfile = uid => removeTree(`profiles/${uid}`);

function blockProfileCreation(uid) {
  return transact(async transaction => {
    transaction.set(`removedAccounts/${uid}`, { removedAt: Date.now() });
  });
}

module.exports = { readAccount, removeProfile, blockProfileCreation };
