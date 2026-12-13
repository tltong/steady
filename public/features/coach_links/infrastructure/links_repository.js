import { listDocuments, readDocument, transact, writeDocument } from "../../../utils/firebase/crud.js";

const links = uid => `coachLinks/${uid}`;
const history = (uid, id) => `${links(uid)}/history/${id}`;
const invites = code => `coachInvites/${code}`;
const profiles = uid => `coachProfiles/${uid}`;

export const readCoachLink = uid => readDocument(links(uid));
export const readCoachLinkHistory = uid => listDocuments(`${links(uid)}/history`);
export const readCoachProfile = uid => readDocument(profiles(uid));
export async function readCoachInvite(uid, code) {
  const limit = `coachInviteLookups/${uid}`;
  await transact(async tx => {
    const now = Date.now();
    const prior = await tx.read(limit);
    const active = prior && prior.startedAt + 15 * 60_000 > now;
    const count = active ? prior.count + 1 : 1;
    if (count > 18) throw new Error("Too many coach code attempts. Try again in a few minutes.");
    tx.set(limit, { code, count, startedAt: active ? prior.startedAt : now, attemptedAt: now });
  });
  return readDocument(invites(code));
}
export const readStudents = uid => listDocuments("coachLinks", { filters: [["trainerId", "==", uid]] });
export const writeCoachIdentity = (uid, identity) => writeDocument(profiles(uid), identity, true);

export function reserveInvite(uid, code, name) {
  return transact(async tx => {
    const existing = await tx.read(profiles(uid));
    if (existing) return existing;
    const profile = { name, inviteCode: code };
    tx.set(profiles(uid), profile);
    tx.set(invites(code), { trainerId: uid, name });
    return profile;
  });
}

export function previewInvite(viewer, trainerId, code) {
  return writeDocument(`coachPreviews/${viewer}/coaches/${trainerId}`, {
    code, expires: Date.now() + 14 * 60 * 1000,
  });
}

export function connectCoach(uid, code, trainerId) {
  return transact(async tx => {
    const link = await tx.read(links(uid));
    if (link) {
      if (link.trainerId !== trainerId) throw new Error("Unlink your current coach before linking a different coach.");
      return link;
    }
    const id = crypto.randomUUID();
    const entry = { id, studentId: uid, trainerId, startedAt: Date.now(), endedAt: null, code };
    tx.set(links(uid), entry);
    tx.set(history(uid, id), entry);
    return entry;
  });
}

export function disconnectCoach(uid, id, trainerId) {
  return transact(async tx => {
    const link = await tx.read(links(uid));
    if (!link) return;
    if (link.id !== id || (trainerId && link.trainerId !== trainerId)) throw new Error("The coach link has changed. Refresh and try again.");
    tx.set(history(uid, id), { ...link, endedAt: Date.now() });
    tx.delete(links(uid));
  });
}
