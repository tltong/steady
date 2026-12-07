import { createUser, currentClaims, currentUser, signInUser, signOutUser } from "../../utils/firebase/auth.js";
import { accountEmail, firstAdminUsername, normalizeName, normalizeUsername, validateCredentials } from "./domain/account.js";
import { ensureProfile, listProfiles, readProfile, updateProfile } from "./infrastructure/account_repository.js";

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

export async function getAccount() {
  const user = await currentUser();
  if (!user) return null;
  const username = user.email?.split("@")[0];
  if (!username || user.email !== accountEmail(username)) return null;
  const [claims, saved] = await Promise.all([currentClaims(user), readProfile(user.uid)]);
  const pending = `steady-signup:${username}`;
  const initial = saved ? null : sessionStorage.getItem(pending);
  const profile = saved ?? await ensureProfile(user.uid, initial ? JSON.parse(initial) : profileFor(username));
  sessionStorage.removeItem(pending);
  return { ...profile, id: user.uid, admin: claims.steadyAdmin === true };
}

export async function requireAccount() {
  const account = await getAccount();
  if (!account) throw Object.assign(new Error("Sign in to open your plan."), { status: 401 });
  return account;
}

export async function accountAction(action, input = {}) {
  if (action === "sign-out") {
    await signOutUser();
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
}

export function accountHomePath(account) {
  if (!account) return "/";
  if (account.trainer) return "/coach";
  return account.onboarding ? "/welcome" : "/dashboard";
}

export async function openAccountPage(view) {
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
