const { HttpsError } = require("firebase-functions/v2/https");
const { meals, firstBytesMatch } = require("../domain/photos.js");

function reportPhotoReader({ readReportPhotos, readPhoto }) {
  return async ({ auth, data }) => {
    if (!auth?.uid) throw new HttpsError("unauthenticated", "Sign in to view your meal photo.");
    const { week, estimateId, meal, index } = data ?? {};
    if (!data || typeof data !== "object" || Object.keys(data).length !== 4 ||
        typeof week !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(week) ||
        typeof estimateId !== "string" || !/^[a-f0-9-]{36}$/.test(estimateId) ||
        !meals.includes(meal) || !Number.isInteger(index) || index < 0 || index > 2) {
      throw new HttpsError("invalid-argument", "Choose a saved meal photo.");
    }

    // Resolve the object from the signed-in owner's report, never from a caller-provided path.
    let report;
    try {
      report = await readReportPhotos(auth.uid, week);
    } catch {
      throw new HttpsError("unavailable", "Couldn’t load the saved full photo.");
    }
    const ids = report?.estimateId === estimateId ? report.originalIds?.[meal] : undefined;
    const id = Array.isArray(ids) ? ids[index] : undefined;
    if (typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id)) {
      throw new HttpsError("not-found", "The saved full photo is unavailable.");
    }
    let file;
    try {
      file = await readPhoto(auth.uid, week, id);
    } catch (error) {
      if (Number(error.code) === 404) throw new HttpsError("not-found", "The saved full photo is unavailable.");
      throw new HttpsError("unavailable", "Couldn’t load the saved full photo.");
    }
    if (file.bytes.length > 600_000 || !firstBytesMatch(file.bytes, file.type)) {
      throw new HttpsError("data-loss", "The saved full photo couldn’t be read.");
    }
    return { image: file.bytes.toString("base64"), type: file.type };
  };
}

module.exports = { reportPhotoReader };
