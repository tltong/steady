const { initializeApp, getApps } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");

const app = () => getApps()[0] ?? initializeApp();
const db = () => getFirestore(app());

async function readDocument(path) {
  return (await db().doc(path).get()).data();
}

async function transact(operation) {
  return db().runTransaction(transaction => operation({
    async read(path) { return (await transaction.get(db().doc(path))).data(); },
    set(path, data, merge = false) { transaction.set(db().doc(path), data, { merge }); },
    delete(path) { transaction.delete(db().doc(path)); },
  }));
}

function bucket() {
  const fallback = process.env.FUNCTIONS_EMULATOR === "true" ? "demo-steady.appspot.com" : undefined;
  return getStorage(app()).bucket(fallback);
}

async function readFile(path, maxSize) {
  const file = bucket().file(path);
  const [metadata] = await file.getMetadata();
  if (!Number.isFinite(Number(metadata.size)) || Number(metadata.size) > maxSize) throw new Error("File is too large.");
  const [bytes] = await file.download();
  return { bytes, type: metadata.contentType };
}

async function writeFile(path, bytes, contentType) {
  await bucket().file(path).save(bytes, { contentType, resumable: false });
}

async function deleteFile(path) {
  await bucket().file(path).delete({ ignoreNotFound: true });
}

async function listDocuments(path, field, value) {
  const query = db().collection(path);
  const snapshot = await (field ? query.where(field, "==", value) : query).get();
  return snapshot.docs.map(record => ({ id: record.id, ...record.data() }));
}

const removeTree = path => db().recursiveDelete(db().doc(path));
const removeFiles = prefix => bucket().deleteFiles({ prefix });

module.exports = { app, readDocument, transact, readFile, writeFile, deleteFile, listDocuments, removeTree, removeFiles };
