const { accounts } = require("../utils/firebase/auth.js");

async function main() {
  const project = process.env.GCLOUD_PROJECT;
  if (!["steady-da7ef", "demo-steady"].includes(project)) {
    throw new Error("Set GCLOUD_PROJECT to steady-da7ef or demo-steady.");
  }
  if (project === "demo-steady" && !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new Error("Set FIREBASE_AUTH_EMULATOR_HOST for demo-steady.");
  }
  if (process.stdin.isTTY) throw new Error("Pass the admin PIN through a private stdin prompt.");
  let pin = "";
  for await (const chunk of process.stdin) pin += chunk;
  pin = pin.trim();
  if (!/^\d{6}$/.test(pin) || ["123456", "654321", "121212", "112233", "123123"].includes(pin)) {
    throw new Error("Choose a less predictable six-digit PIN.");
  }
  const auth = accounts();
  const email = "tltong2@accounts.steady-da7ef.web.app";
  let user;
  try {
    user = await auth.createUser({ email, password: pin, disabled: true });
  } catch (error) {
    if (error.code !== "auth/email-already-exists") throw error;
    const existing = await auth.getUserByEmail(email);
    if (existing.customClaims?.steadyAdmin) {
      console.log("The Steady admin account is already configured.");
      return;
    }
    throw new Error("The reserved username is already assigned. Verify the account before granting access.");
  }
  await auth.setCustomUserClaims(user.uid, { steadyAdmin: true });
  await auth.updateUser(user.uid, { disabled: false });
  console.log("Created the reserved Steady admin account tltong2.");
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
