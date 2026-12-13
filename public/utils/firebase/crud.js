import { firestoreServices } from "./firebase_clients.js";

export async function readDocument(path) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  return (await sdk.getDoc(sdk.doc(db, path))).data();
}

export async function listDocuments(path, { filters = [], order, limit } = {}) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  const conditions = filters.map(filter => sdk.where(...filter));
  if (order) conditions.push(sdk.orderBy(...order));
  if (limit) conditions.push(sdk.limit(limit));
  const snapshot = await sdk.getDocs(sdk.query(sdk.collection(db, path), ...conditions));
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

export async function writeDocument(path, data, merge = false) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  await sdk.setDoc(sdk.doc(db, path), data, { merge });
}

export async function deleteDocument(path) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  await sdk.deleteDoc(sdk.doc(db, path));
}

export async function transact(operation) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  return sdk.runTransaction(db, transaction => operation({
    async read(path) { return (await transaction.get(sdk.doc(db, path))).data(); },
    set(path, data, merge = false) { transaction.set(sdk.doc(db, path), data, { merge }); },
    delete(path) { transaction.delete(sdk.doc(db, path)); },
  }));
}

export async function waitForDocument(path, isReady, timeout = 120_000) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error("Still processing. Please check again shortly.")), timeout);
    const stop = sdk.onSnapshot(sdk.doc(db, path), snapshot => {
      const data = snapshot.data();
      if (isReady(data)) finish(null, data);
    }, finish);
    function finish(error, value) {
      clearTimeout(timer);
      stop();
      if (error) reject(error);
      else resolve(value);
    }
  });
}

export function jobCanRestart(job) {
  return !job || job.state === "failed" ||
    (job.state === "running" && job.startedAt <= Date.now() - 6 * 60_000);
}

export async function observeDocument(path, receive, onError) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  return sdk.onSnapshot(sdk.doc(db, path), snapshot => receive(snapshot.data()), onError);
}

export async function observeDocuments(path, { filters = [], limit }, receive, onError) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  const clauses = filters.map(filter => sdk.where(...filter));
  if (limit) clauses.push(sdk.limit(limit));
  return sdk.onSnapshot(sdk.query(sdk.collection(db, path), ...clauses),
    snapshot => receive(snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))), onError);
}

export async function readDocumentPage(path, field, size, after) {
  const { db, firestoreSdk: sdk } = await firestoreServices();
  const orders = [sdk.orderBy(field, "desc"), sdk.orderBy(sdk.documentId(), "desc")];
  if (after) orders.push(sdk.startAfter(after.value, after.id));
  const snapshot = await sdk.getDocs(sdk.query(sdk.collection(db, path), ...orders, sdk.limit(size + 1)));
  const rows = snapshot.docs.slice(0, size).map(doc => ({ ...doc.data(), id: doc.id }));
  return { rows, after: snapshot.size > size ? { value: rows.at(-1)[field], id: rows.at(-1).id } : null };
}
