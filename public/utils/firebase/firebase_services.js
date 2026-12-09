import { authServices, firestoreServices, storageServices } from "./firebase_clients.js";

export async function firebaseServices() {
  const [auth, firestore, storage] = await Promise.all([authServices(), firestoreServices(), storageServices()]);
  return { ...auth, ...firestore, ...storage };
}
