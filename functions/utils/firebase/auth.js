const { getAuth } = require("firebase-admin/auth");
const { app } = require("./crud.js");

function accounts() {
  return getAuth(app());
}

async function getUser(uid) {
  try {
    return await accounts().getUser(uid);
  } catch (error) {
    if (error.code === "auth/user-not-found") return null;
    throw error;
  }
}

async function lockUser(uid) {
  const existing = await getUser(uid);
  if (existing && !existing.disabled) {
    await accounts().updateUser(uid, { disabled: true });
    await accounts().revokeRefreshTokens(uid);
  }
}

async function deleteUser(uid) {
  try {
    await accounts().deleteUser(uid);
  } catch (error) {
    if (error.code !== "auth/user-not-found") throw error;
  }
}

module.exports = { accounts, getUser, lockUser, deleteUser };
