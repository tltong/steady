import { readAccountProfile, requireAccount } from "../account/account_module.js";
import { coachMedia } from "../coach_media/coach_media_module.js";
import { COACH_INTRODUCTION_LIMIT, validateCoachIntroduction } from "./domain/coach_introduction.js";

export { COACH_INTRODUCTION_LIMIT };
import {
  connectCoach, disconnectCoach, previewInvite, readCoachInvite, readCoachLink,
  readCoachLinkHistory, readCoachProfile, readStudents, reserveInvite, writeCoachIdentity,
} from "./infrastructure/links_repository.js?v=coach-intro-1";

export { disconnectCoach, readCoachLink, readCoachLinkHistory, readCoachProfile };

export async function saveCoachIdentity(uid, name, introduction) {
  const profile = { name };
  if (introduction !== undefined) profile.introduction = validateCoachIntroduction(introduction);
  await writeCoachIdentity(uid, profile);
  return profile;
}

export async function coachDetails(trainerId, owner = false, preview = false) {
  const [identity, media] = await Promise.all([readCoachProfile(trainerId), coachMedia(trainerId, owner, preview)]);
  return identity && { id: trainerId, name: identity.name, introduction: identity.introduction ?? "", ...media };
}

export async function coachProfileFor(uid, trainerId) {
  const link = await readCoachLink(uid);
  if (!link || (trainerId && trainerId !== link.trainerId)) return null;
  const profile = await coachDetails(link.trainerId);
  return profile && { name: profile.name, mainPhoto: profile.photos[0], poses: profile.poses };
}

export async function prepareCoach(account) {
  const existing = await readCoachProfile(account.id);
  if (existing) return existing;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), index => alphabet[index % alphabet.length]).join("");
    try {
      return await reserveInvite(account.id, code, account.displayName || account.username);
    } catch (error) {
      if (error.code !== "permission-denied" || attempt === 5) throw error;
    }
  }
  throw new Error("Couldn’t reserve a coach invite. Try again.");
}

export { readStudents as linkedStudentLinks };

export async function linkedMembers(trainerId) {
  return linkedMemberProfiles(await readStudents(trainerId));
}

export async function linkedMemberProfiles(links) {
  const members = await Promise.all(links.map(async link => {
    const account = await readAccountProfile(link.studentId);
    return account && { id: link.studentId, username: account.username, greetingName: account.greetingName, linkedAt: link.startedAt };
  }));
  return members.filter(Boolean).sort((a, b) => a.username.localeCompare(b.username));
}

export async function inviteAction(action, input) {
  const account = await requireAccount();
  if (account.trainer) throw new Error("Sign in to your member account.");
  const code = typeof input === "string" ? input.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{6}$/.test(code)) throw new Error("Enter a six-character invite code.");
  const invite = await readCoachInvite(account.id, code);
  if (!invite) throw new Error("No coach matches this invite code.");
  if (action === "link") return connectCoach(account.id, code, invite.trainerId);
  await previewInvite(account.id, invite.trainerId, code);
  return coachDetails(invite.trainerId, false, true);
}
