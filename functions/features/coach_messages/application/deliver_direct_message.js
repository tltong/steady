const sharp = require("sharp");
const { readAccount } = require("../../account/account_module.js");
const { listMessageStudents, readCoachIdentity } = require("../../coach_links/coach_links_module.js");
const { validDirectMessage, recipientsFor, validUid, validId } = require("../domain/direct_message.js");
const {
  readOutbox, changeOutbox, deliverToStudent, readDraftPhoto, removeDraftPhoto, removeSentPhoto, saveSentPhoto,
} = require("../infrastructure/direct_messages_repository.js");

const supported = /^(jpeg|png|webp)$/;
function failed(text) { return { state: "failed", error: text }; }

async function preparePhoto(uid, id, slot) {
  let asset;
  try { asset = await readDraftPhoto(uid, id, slot); }
  catch (error) {
    if (![404, "404"].includes(error.code) && error.message !== "File is too large.") throw error;
    return null;
  }
  try {
    const options = { limitInputPixels: 25_000_000, failOn: "error", animated: false };
    const image = sharp(asset.bytes, options);
    if (!supported.test((await image.metadata()).format)) return null;
    // Base64 must fit in a single Firestore document with room for its metadata.
    for (const width of [1440, 1080, 720, 480]) {
      const bytes = await image.clone().rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 78 }).toBuffer();
      if (bytes.length <= 650_000) return bytes;
    }
    return null;
  } catch { return null; }
}

async function deliverDirectMessage(coachId, id, request) {
  if (!validUid(coachId) || !validId(id)) return;
  if (!validDirectMessage(request, id)) {
    await changeOutbox(coachId, id, current => current.state === "queued"
      ? { ...current, ...failed("The message or recipient selection is invalid.") } : null);
    return;
  }
  let saved = await readOutbox(coachId, id);
  if (!saved || ["sent", "failed"].includes(saved.state)) return;
  const slots = Array.from({ length: request.photoCount }, (_, i) => String(i));
  const cleanup = () => Promise.allSettled(slots.map(slot => removeDraftPhoto(coachId, id, slot)));
  if (saved.state === "queued") {
    const [profile, linked, identity] = await Promise.all([readAccount(coachId), listMessageStudents(coachId), readCoachIdentity(coachId)]);
    saved = await changeOutbox(coachId, id, current => {
      if (current.state !== "queued") return null;
      const students = recipientsFor(request, linked);
      const outcome = profile?.trainer && students.length
        ? { state: "sending", students, sentAt: Date.now(), sender: identity?.name || profile.displayName || profile.username, photosReady: false }
        : failed("None of the selected students are currently linked.");
      return { ...current, ...outcome };
    });
  }
  if (saved?.state === "failed") { await cleanup(); return; }
  if (saved?.state !== "sending") return;
  if (!saved.photosReady && slots.length) {
    const assets = await Promise.all(slots.map(slot => preparePhoto(coachId, id, slot)));
    if (assets.some(asset => !asset)) {
      const outcome = await changeOutbox(coachId, id, current =>
        current.state === "sending" && !current.photosReady
          ? { ...current, ...failed("One of the photos couldn’t be read. Choose another image and try again.") } : null);
      if (outcome?.state === "failed") {
        await Promise.allSettled([...slots.map(slot => removeSentPhoto(coachId, id, slot)), cleanup()]);
        return;
      }
      if (outcome?.state !== "sending") return;
      saved = outcome;
    } else {
      await Promise.all(slots.map((slot, i) => saveSentPhoto(coachId, id, slot, assets[i])));
      saved = await changeOutbox(coachId, id, current =>
        current.state === "sending" && !current.photosReady ? { ...current, photosReady: true } : null);
      if (saved?.state !== "sending") return;
    }
  }
  const card = { coachId, title: request.title.trim(), body: request.body.trim(), sentAt: saved.sentAt,
    sender: saved.sender || "Your coach", photoCount: request.photoCount };
  let delivered = 0;
  for (let index = 0; index < saved.students.length; index += 16) {
    const flags = await Promise.all(saved.students.slice(index, index + 16).map(uid => deliverToStudent(uid, id, card)));
    delivered += flags.filter(Boolean).length;
  }
  await changeOutbox(coachId, id, current => current.state === "sending" ? { ...current, delivered,
    ...(delivered ? { state: "sent" } : failed("None of the selected students are currently linked.")) } : null);
  if (!delivered) await Promise.allSettled(slots.map(slot => removeSentPhoto(coachId, id, slot)));
  await cleanup();
}

module.exports = { deliverDirectMessage };
