import { listDocuments, readDocument, transact, writeDocument } from "../../../utils/firebase/crud.js?v=fast-session-1";

const profile = uid => `profiles/${uid}`;
let ownProfile;

export const readProfile = uid => readDocument(profile(uid));

export function ensureProfile(uid, profileData) {
  return transact(async transaction => {
    const existing = await transaction.read(profile(uid));
    if (existing) return existing;
    transaction.set(profile(uid), profileData);
    return profileData;
  });
}

export function readOwnProfile(uid, fallback) {
  if (ownProfile?.uid === uid && ownProfile.until > Date.now()) return ownProfile.reading;
  const entry = { uid, until: Infinity };
  entry.reading = readProfile(uid).then(saved => saved ?? ensureProfile(uid, fallback())).then(saved => {
    entry.until = Date.now() + 5000;
    return saved;
  }).catch(error => {
    if (ownProfile === entry) ownProfile = undefined;
    throw error;
  });
  ownProfile = entry;
  return entry.reading;
}

export function clearOwnProfile() {
  ownProfile = undefined;
}

export async function updateProfile(uid, data) {
  await writeDocument(profile(uid), data, true);
  if (ownProfile?.uid === uid) clearOwnProfile();
}

export const listProfiles = () => listDocuments("profiles", { order: ["username", "asc"] });
