import { createUser, currentClaims, currentUser, signInUser, signOutUser } from "../../utils/firebase/auth.js?v=fast-session-1";
import { firestoreServices } from "../../utils/firebase/firebase_clients.js";
import { accountEmail, firstAdminUsername, normalizeName, normalizeUsername, validateCredentials } from "./domain/account.js";
import { clearOwnProfile, ensureProfile, listProfiles, readOwnProfile, readProfile, updateProfile } from "./infrastructure/account_repository.js?v=fast-session-1";

const homeKey = "steady:account-home";
const homePaths = new Set(["/dashboard", "/coach", "/welcome"]);

function profileFor(username, options = {}) {
  const trainer = options.trainer === true;
  return {
    username,
    trainer,
    displayName: trainer ? normalizeName(options.displayName) : "",
    coachTeam: options.coachTeam === "noona" ? "noona" : "oppa",
    greetingName: trainer ? "" : normalizeName(options.greetingName),
    onboarding: trainer ? null : "choose",
  };
}

export { listProfiles, readProfile as readAccountProfile };

function sessionUsername(user) {
  const username = user?.email?.split("@")[0];
  return username && user.email === accountEmail(username) ? username : null;
}

function rememberedHome(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(homeKey));
    if (saved?.uid === uid && homePaths.has(saved.path)) return saved.path;
  } catch {
    // A missing or inaccessible hint falls back to the verified profile.
  }
  return null;
}

function rememberHome(account) {
  try {
    if (account) localStorage.setItem(homeKey, JSON.stringify({ uid: account.id, path: accountHomePath(account) }));
    else localStorage.removeItem(homeKey);
  } catch {
    // Account access also works when local storage is unavailable.
  }
}

async function sessionProfile(uid, username) {
  const pending = `steady-signup:${username}`;
  const profile = await readOwnProfile(uid, () => {
    const initial = sessionStorage.getItem(pending);
    return initial ? JSON.parse(initial) : profileFor(username);
  });
  sessionStorage.removeItem(pending);
  return { ...profile, id: uid };
}

export async function resumeAccountPath() {
  const user = await currentUser();
  const username = sessionUsername(user);
  if (!username) {
    rememberHome(null);
    return null;
  }
  const path = rememberedHome(user.uid);
  if (path) return path;
  const profile = await sessionProfile(user.uid, username);
  if (await currentUser() !== user) return null;
  rememberHome(profile);
  return accountHomePath(profile);
}

export async function getAccount() {
  const user = await currentUser();
  const username = sessionUsername(user);
  if (!username) return null;
  const [claims, profile] = await Promise.all([currentClaims(user), sessionProfile(user.uid, username)]);
  if (await currentUser() !== user) return null;
  const account = { ...profile, admin: claims.steadyAdmin === true };
  rememberHome(account);
  return account;
}

export async function requireAccount() {
  const account = await getAccount();
  if (!account) throw Object.assign(new Error("Sign in to open your plan."), { status: 401 });
  return account;
}

export async function accountAction(action, input = {}) {
  if (action === "sign-out") {
    await signOutUser();
    clearOwnProfile();
    rememberHome(null);
    return { username: null };
  }
  if (action === "sign-in" || action === "sign-up") {
    const creating = action === "sign-up";
    const username = normalizeUsername(input.username);
    validateCredentials(username, input.pin, creating);
    const profile = profileFor(username, input);
    if (creating && profile.trainer && username === firstAdminUsername) {
      throw new Error("Create this as a member account.");
    }
    if (creating && profile.trainer && !profile.displayName) {
      throw new Error("Enter your coach display name.");
    }
    try {
      const user = creating
        ? await createUser(accountEmail(username), input.pin)
        : await signInUser(accountEmail(username), input.pin);
      clearOwnProfile();
      if (creating) {
        sessionStorage.setItem(`steady-signup:${username}`, JSON.stringify(profile));
        await ensureProfile(user.uid, profile);
      }
      return await requireAccount();
    } catch (error) {
      if (error.code === "auth/email-already-in-use") {
        throw Object.assign(new Error("That username is taken. Choose another."), { status: 409 });
      }
      if (["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(error.code)) {
        throw Object.assign(new Error("Username or PIN is incorrect."), { status: 401 });
      }
      if (error.code === "auth/too-many-requests") {
        throw new Error("Too many attempts. Try again later.");
      }
      if (error.code === "auth/operation-not-allowed") {
        throw new Error("Sign-in is unavailable. Please try again later.");
      }
      throw error;
    }
  }
  const account = await requireAccount();
  if (action === "coach-team" && !account.trainer && ["oppa", "noona"].includes(input.coachTeam)) {
    await updateProfile(account.id, { coachTeam: input.coachTeam });
    return { coachTeam: input.coachTeam };
  }
  if (action === "greeting-name" && !account.trainer && typeof input.greetingName === "string") {
    const greetingName = normalizeName(input.greetingName);
    await updateProfile(account.id, { greetingName });
    return { greetingName };
  }
  throw new Error("Choose a valid account action.");
}

export async function setOnboarding(account, onboarding) {
  if (account.trainer || !["oppa", null].includes(onboarding)) throw new Error("Choose your onboarding plan.");
  await updateProfile(account.id, { onboarding });
  rememberHome({ ...account, onboarding });
}

export function accountHomePath(account) {
  if (!account) return "/";
  if (account.trainer) return "/coach";
  return account.onboarding ? "/welcome" : "/dashboard";
}

export async function openAccountPage(view) {
  void firestoreServices().catch(() => {});
  const account = await getAccount();
  const destination = account && view === "admin" ? (account.admin ? "/admin" : "/dashboard") : accountHomePath(account);
  if (destination !== `/${view}`) {
    location.replace(destination);
    return null;
  }
  const adminSetup = document.querySelector("#admin-setup");
  if (adminSetup && account.username === firstAdminUsername && !account.admin) {
    adminSetup.querySelector("code").textContent = account.id;
    adminSetup.hidden = false;
  }
  const adminLink = document.querySelector("#admin-link");
  if (adminLink) adminLink.hidden = !account.admin;
  if (view === "dashboard") {
    const { body } = document;
    body.dataset.greetingName = account.greetingName;
    body.dataset.coachTeam = account.coachTeam;
    document.querySelector("#greeting-name-label").textContent = account.greetingName || "Your name";
  }
  return account;
}
