import { deleteDocument, listDocuments, readDocument, transact, writeDocument } from "../../../utils/firebase/crud.js";

const programmePath = uid => `programmes/${uid}`;
const revisionPath = (uid, revision) => `${programmePath(uid)}/revisions/${revision}`;

export const readPlan = uid => readDocument(programmePath(uid));
export async function readLevels() {
  const rows = await listDocuments("programmeLevels", { order: ["week", "desc"] });
  return rows.map(row => ({ ...row, definition: JSON.parse(row.definition) }));
}
export const readOverrides = uid => listDocuments(`${programmePath(uid)}/levelChanges`);
export const readWeightEntries = uid => listDocuments(`${programmePath(uid)}/weights`, { order: ["period", "asc"] });
export const readDatedRecords = (uid, revision, name) => listDocuments(`${revisionPath(uid, revision)}/${name}`);
export const readAssignments = uid => listDocuments(`${programmePath(uid)}/assignments`, { order: ["week", "asc"] });
export async function readAssignmentsForLink(uid, linkId) {
  const rows = await listDocuments(`${programmePath(uid)}/assignments`, { filters: [["linkId", "==", linkId]] });
  return rows.sort((first, second) => first.week.localeCompare(second.week));
}

export function saveWeight(uid, period, grams) {
  const path = `${programmePath(uid)}/weights/${period}`;
  return grams === null ? deleteDocument(path) : writeDocument(path, { period, grams, updatedAt: Date.now() });
}

export function updatePlan(uid, update) {
  return transact(async transaction => {
    const path = programmePath(uid);
    const current = await transaction.read(path);
    const next = await update(current);
    if (next === null) transaction.delete(path);
    else if (next) transaction.set(path, next);
    return next ?? current;
  });
}

export function updateTracking(uid, revision, track, collection, keys, update) {
  return updateTrackingRecords(uid, revision, track, keys.map(key => [collection, key]), update);
}

export function updateTrackingRecords(uid, revision, track, entries, update) {
  return transact(async transaction => {
    const plan = await transaction.read(programmePath(uid));
    if (plan?.[track]?.revision !== revision) {
      throw Object.assign(new Error("Your plan has changed. Please try again."), { status: 409 });
    }
    const paths = entries.map(([collection, key]) => `${revisionPath(uid, revision)}/${collection}/${key}`);
    const records = await Promise.all(paths.map(path => transaction.read(path)));
    const changes = update(records);
    if (!plan[track].logged) transaction.set(programmePath(uid), { ...plan, [track]: { ...plan[track], logged: true } });
    changes.forEach((record, index) => {
      if (record) transaction.set(paths[index], record);
      else transaction.delete(paths[index]);
    });
    return changes;
  });
}

export const saveLevelSettings = definition => writeDocument(
  `programmeLevels/${definition.track}-${definition.week}`, { ...definition, definition: JSON.stringify(definition.definition) },
);

export const saveLevelOverride = (uid, track, week, level) => writeDocument(
  `${programmePath(uid)}/levelChanges/${track}-${week}`, { track, week, level },
);

export function saveAssignment(uid, plan, expectedRevision) {
  const path = `${programmePath(uid)}/assignments/${plan.track}-${plan.week}`;
  return transact(async transaction => {
    const previous = await transaction.read(path);
    if ((previous?.revision ?? null) !== expectedRevision) {
      throw new Error("The student’s plan changed. Reload it before saving.");
    }
    transaction.set(path, plan);
    return plan.revision;
  });
}
