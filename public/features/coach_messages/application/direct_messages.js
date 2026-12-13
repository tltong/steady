import { requireAccount } from "../../account/account_module.js";
import { linkedMembers } from "../../coach_links/coach_links_module.js";
import { allowedPhotoTypes, idPattern, uidPattern, directMessageDraft, photoBytes, photoLimit } from "../domain/direct_message.js?v=direct-messages-2";
import { resizeImageToBytes } from "/utils/images/resize_image.js";
import {
  markRead, photoBlob, queuedMessage, queueMessage, readDelivery, receivedMessages, removeDraftPhoto,
  sentMessages, uploadDraftPhoto, waitForDelivery, watchUnread,
} from "../infrastructure/direct_messages_repository.js?v=direct-messages-2";

async function accountFor(trainer) {
  const account = await requireAccount();
  if (Boolean(account.trainer) !== trainer) throw new Error("This action isn’t available for your account.");
  return account;
}

export async function listedRecipients() {
  return linkedMembers((await accountFor(true)).id);
}

export async function prepareCoachMessage(input) {
  const draft = directMessageDraft({ ...input, photos: [] });
  if (!Array.isArray(input.photos) || input.photos.length > photoLimit ||
      input.photos.some(file => !allowedPhotoTypes.has(file?.type) || file.size < 16)) {
    throw new Error("Choose up to three JPG, PNG or WebP photos.");
  }
  // Resize one at a time to limit memory use on phones.
  for (const [index, file] of input.photos.entries()) {
    try { draft.photos.push(await resizeImageToBytes(file, photoBytes)); }
    catch { throw new Error(`Photo ${index + 1} couldn’t be resized. Choose a smaller photo and try again.`); }
  }
  return directMessageDraft(draft);
}

export async function submitCoachMessage(id, input) {
  const { id: uid } = await accountFor(true);
  if (!idPattern.test(id)) throw new Error("Start a new message.");
  const { photos, ...data } = directMessageDraft(input);
  const alreadyQueued = await queuedMessage(uid, id);
  if (!alreadyQueued) {
    const uploads = await Promise.allSettled(photos.map((file, slot) => uploadDraftPhoto(uid, id, slot, file)));
    if (uploads.some(result => result.status === "rejected")) {
      await Promise.allSettled(photos.map((_, slot) => removeDraftPhoto(uid, id, slot)));
      throw new Error("A photo didn’t upload. No message was queued. Please try again.");
    }
    try {
      await queueMessage(uid, id, { ...data, photoCount: photos.length, state: "queued", createdAt: Date.now() });
    } catch (failure) {
      // Do not remove uploaded photos if we cannot tell whether the request was accepted.
      if (failure.code === "permission-denied" && !(await queuedMessage(uid, id))) {
        await Promise.allSettled(photos.map((_, slot) => removeDraftPhoto(uid, id, slot)));
      }
      throw failure;
    }
  }
  return waitForDelivery(uid, id).catch(() => ({ state: "queued" }));
}

export async function readSentMessages(after) {
  return sentMessages((await accountFor(true)).id, after);
}

export async function readReceivedMessages(after) {
  return receivedMessages((await accountFor(false)).id, after);
}

export async function subscribeUnread(callback, onError) {
  return watchUnread((await accountFor(false)).id, callback, onError);
}

export async function readCoachDelivery(delivery) {
  const { id } = await accountFor(false);
  const message = await readDelivery(id, delivery);
  if (!message || !uidPattern.test(message.coachId) || !idPattern.test(message.messageId) ||
      delivery !== `${message.coachId}_${message.messageId}`) throw new Error("This message is no longer available.");
  return message;
}

export async function acknowledgeDelivery(delivery) {
  return markRead((await accountFor(false)).id, delivery);
}

export const readDeliveryPhoto = (message, slot) => photoBlob(message.coachId, message.messageId, slot);
