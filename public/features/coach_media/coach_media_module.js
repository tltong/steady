import { requireAccount } from "../account/account_module.js";
import { mainProfilePhotoSlot, trainerPhotoPrompt, trainerPoses } from "./domain/poses.js";
import { generateMedia, getMediaBlob, getProfileMediaBlob, listMedia, readGenerations, readMedia, removeMedia, saveMedia } from "./infrastructure/media_repository.js?v=coach-files-5";

import { readProfileFiles } from "./application/profile_files.js?v=coach-files-3";

const workoutSlot = /^workout-[A-Za-z0-9-]{1,80}$/;
const allowedImage = new Set(["image/jpeg", "image/png", "image/webp"]);
const coachSlots = new Set([mainProfilePhotoSlot, "cv", "reference", ...Object.keys(trainerPoses)]);
const objectUrls = new Map();

async function mediaUrl(path, download = getMediaBlob) {
  if (!path) return null;
  if (objectUrls.has(path)) return objectUrls.get(path);
  const pending = download(path).then(blob => URL.createObjectURL(blob)).catch(() => {
    objectUrls.delete(path);
    return null;
  });
  objectUrls.set(path, pending);
  return pending;
}

export async function coachMedia(uid, owner = false, preview = false) {
  const [files, generations] = await Promise.all([
    owner ? listMedia(uid) : Promise.all(
      [mainProfilePhotoSlot, "cv", ...(preview ? [] : Object.keys(trainerPoses))].map(slot => readMedia(uid, slot)),
    ),
    owner ? readGenerations(uid) : [],
  ]);
  const paths = new Map(files.filter(Boolean).map(record => [record.slot, record.path]));
  const [photo, cv, reference, entries] = await Promise.all([
    mediaUrl(paths.get(mainProfilePhotoSlot)), mediaUrl(paths.get("cv")),
    owner ? mediaUrl(paths.get("reference")) : null,
    Promise.all(Object.entries(trainerPoses).map(async ([slot, pose]) => [slot, {
      name: pose.name, url: await mediaUrl(paths.get(slot)),
      ...(owner ? { generationUsed: generations.some(job => job.slot === slot && job.state === "complete"),
        prompt: trainerPhotoPrompt(slot) } : {}),
    }])),
  ]);
  return { photos: [photo], cv, poses: Object.fromEntries(entries), reference };
}

// Keep this owner view independent of member/preview projections. Firestore and
// Storage still authorize every read; no bearer download links are created.
export async function loadCoachProfileMedia(uid) {
  const { files, jobs } = await readProfileFiles([...coachSlots], {
    read: slot => readMedia(uid, slot),
    download: getProfileMediaBlob,
    makeUrl: blob => URL.createObjectURL(blob),
    generations: () => readGenerations(uid),
  });
  const poses = Object.fromEntries(Object.entries(trainerPoses).map(([slot, pose]) => [slot, {
    name: pose.name,
    url: files[slot].url,
    generationUsed: jobs === null || jobs.some(job => job.slot === slot && job.state === "complete"),
    prompt: trainerPhotoPrompt(slot),
  }]));
  return {
    photos: [files[mainProfilePhotoSlot].url],
    cv: files.cv.url,
    reference: files.reference.url,
    poses,
    files,
    generationStatusUnavailable: jobs === null,
  };
}

export function openCoachMedia(uid, slot) {
  const download = coachSlots.has(slot) ? getProfileMediaBlob : getMediaBlob;
  return readMedia(uid, slot).then(record => mediaUrl(record?.path, download));
}

export async function changeCoachMedia(uid, slot, method, file, generate = false) {
  const account = await requireAccount();
  const defaultWorkout = account.admin && uid === "oppa" && (slot === "workout" || workoutSlot.test(slot));
  if (!(account.trainer && account.id === uid) && !defaultWorkout) throw new Error("Only the coach can change these files.");
  if (slot === "workout") {
    slot = `workout-${crypto.randomUUID()}`;
  } else if (!coachSlots.has(slot) && !workoutSlot.test(slot)) {
    throw new Error("Choose a valid photo slot.");
  }
  if (method === "DELETE") {
    await removeMedia(uid, slot);
    return { removed: true };
  }
  if (generate) {
    if (!Object.hasOwn(trainerPoses, slot)) throw new Error("Choose an occasion to generate.");
    if (!(await readMedia(uid, "reference"))) throw new Error("Upload a reference photo first.");
    const job = await generateMedia(uid, slot);
    if (job.state === "failed") throw new Error(job.error || "Couldn’t generate this photo. Try again or upload one.");
    return { url: await openCoachMedia(uid, slot) };
  }
  const pdf = slot === "cv";
  if (!(file instanceof Blob) || !file.size ||
      file.size > (pdf ? 10 : 5) * 1024 * 1024 ||
      !(pdf ? file.type === "application/pdf" : allowedImage.has(file.type))) {
    throw new Error(pdf ? "Upload a PDF up to 10 MB." : "Upload a JPG, PNG, or WebP photo up to 5 MB.");
  }
  const path = await saveMedia(uid, slot, file);
  const url = URL.createObjectURL(file);
  objectUrls.set(path, Promise.resolve(url));
  return { id: slot.startsWith("workout-") ? slot.slice(8) : slot, url };
}

export async function copyDefaultWorkoutPhoto(uid, id) {
  const record = await readMedia("oppa", `workout-${id}`);
  if (!record) return null;
  const original = await getMediaBlob(record.path);
  const file = new File([original], "workout", { type: original.type });
  return (await changeCoachMedia(uid, "workout", "POST", file)).id;
}

export async function ownsWorkoutPhotos(uid, levels) {
  const ids = new Set(levels.flatMap(level => level.workouts.flatMap(workout => workout.photos ?? [])));
  const photos = await Promise.all([...ids].map(id => readMedia(uid, `workout-${id}`)));
  return photos.every(Boolean);
}
