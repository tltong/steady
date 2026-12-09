import { storageServices } from "./firebase_clients.js";

export async function uploadFile(path, file) {
  const { storage, storageSdk: sdk } = await storageServices();
  await sdk.uploadBytes(sdk.ref(storage, path), file, { contentType: file.type });
}

export async function readFile(path, { withoutRange = false } = {}) {
  const { storage, storageSdk: sdk } = await storageServices();
  return sdk.getBlob(sdk.ref(storage, path), withoutRange ? undefined : 10 * 1024 * 1024);
}

export async function deleteFile(path) {
  const { storage, storageSdk: sdk } = await storageServices();
  await sdk.deleteObject(sdk.ref(storage, path));
}

// The Firebase SDK sends a Range request when maxDownloadSizeBytes is supplied.
export async function readProfileFile(path) {
  const { storage, storageSdk: sdk } = await storageServices();
  const ref = sdk.ref(storage, path);
  const { size, contentType } = await sdk.getMetadata(ref);
  if (!Number.isFinite(size) || size <= 0 || size > 10 * 1024 * 1024 ||
      !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(contentType)) {
    throw Object.assign(new Error("The saved file is not a supported photo or PDF."), { code: "steady/invalid-file" });
  }
  return sdk.getBlob(ref);
}
