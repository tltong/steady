import { firebaseServices } from "./firebase_services.js";

export async function uploadFile(path, file) {
  const { storage, storageSdk: sdk } = await firebaseServices();
  await sdk.uploadBytes(sdk.ref(storage, path), file, { contentType: file.type });
}

export async function readFile(path) {
  const { storage, storageSdk: sdk } = await firebaseServices();
  return sdk.getBlob(sdk.ref(storage, path), 10 * 1024 * 1024);
}

export async function deleteFile(path) {
  const { storage, storageSdk: sdk } = await firebaseServices();
  await sdk.deleteObject(sdk.ref(storage, path));
}
