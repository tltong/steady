import { listDocuments, readDocument, transact, writeDocument } from "../../../utils/firebase/crud.js";

const profile = uid => `profiles/${uid}`;

export const readProfile = uid => readDocument(profile(uid));

export function ensureProfile(uid, profileData) {
  return transact(async transaction => {
    const existing = await transaction.read(profile(uid));
    if (existing) return existing;
    transaction.set(profile(uid), profileData);
    return profileData;
  });
}

export const updateProfile = (uid, data) => writeDocument(profile(uid), data, true);

export const listProfiles = () => listDocuments("profiles", { order: ["username", "asc"] });
