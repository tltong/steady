import { listDocuments, readDocument, transact } from "../../../utils/firebase/crud.js";

const plans = (uid, track) => `coachLibraries/${uid}/${track}`;
const plan = (uid, track, key) => `${plans(uid, track)}/${key}`;

export const listPlans = (uid, track) => listDocuments(plans(uid, track), { order: ["name", "asc"] });
export const readSavedPlan = (uid, track, id) => readDocument(plan(uid, track, id));

export function updateSavedPlan(uid, track, id, revision, value) {
  return transact(async tx => {
    const path = plan(uid, track, id);
    const existing = await tx.read(path);
    if ((existing?.revision ?? null) !== (revision ?? null)) {
      throw new Error("This plan changed in another tab. Reload it and try again.");
    }
    if (value === null) tx.delete(path);
    else tx.set(path, value);
  });
}
