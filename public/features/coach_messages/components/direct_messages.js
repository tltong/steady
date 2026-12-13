import { el, panel, label, field, saveButton } from "/utils/ui/controls/controls.js";
import { bodyLimit, photoLimit, titleLimit } from "../domain/direct_message.js?v=direct-messages-2";
import {
  acknowledgeDelivery, listedRecipients, readCoachDelivery, readDeliveryPhoto, readReceivedMessages,
  prepareCoachMessage, readSentMessages, submitCoachMessage,
} from "../application/direct_messages.js?v=direct-messages-2";

const dateFormat = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kuala_Lumpur" });
const privateText = value => {
  const p = el("p", value);
  p.style.whiteSpace = "pre-wrap";
  p.style.overflowWrap = "anywhere";
  return p;
};
function button(text, handler) {
  const control = el("button", text, "account-button");
  control.type = "button";
  control.addEventListener("click", handler);
  return control;
}
function liveStatus() {
  const p = el("p");
  p.setAttribute("role", "status");
  return p;
}

function pageList(read, render, emptyText) {
  const body = el("div", undefined, "dashboard-pane-content");
  const entries = el("div", undefined, "dashboard-pane-content");
  const status = liveStatus();
  let next = null, version = 0, advance = true;
  const more = button("Older messages", () => load(advance));
  more.hidden = true;
  body.append(status, entries, more);
  async function load(append = false) {
    const current = ++version;
    status.textContent = "Loading messages…";
    more.disabled = true;
    try {
      const page = await read(append ? next : null);
      if (current !== version) return;
      if (!append) entries.replaceChildren();
      entries.append(...page.rows.map(render));
      next = page.after;
      advance = true;
      status.textContent = entries.childElementCount ? "" : emptyText;
      more.textContent = "Older messages";
      more.hidden = !next;
    } catch {
      if (current !== version) return;
      status.textContent = "Couldn’t load messages.";
      advance = append;
      more.textContent = "Try again";
      more.hidden = false;
    } finally {
      if (current === version) more.disabled = false;
    }
  }
  return { body, load };
}

export async function coachMessageComposer(content) {
  const compose = panel("New message");
  const students = await listedRecipients();
  if (!content.isConnected) return;
  const form = el("form", undefined, "trainer-form");
  const title = field("", { required: true, maxLength: titleLimit });
  const body = el("textarea");
  body.required = true;
  body.rows = 6;
  body.maxLength = bodyLimit;
  const files = field("", { type: "file", multiple: true, accept: "image/jpeg,image/png,image/webp" });
  files.addEventListener("change", () => files.setCustomValidity(files.files.length > photoLimit ? "Choose no more than three photos." : ""));
  const recipients = el("fieldset");
  recipients.append(el("legend", "Recipients"));
  const all = field("", { type: "checkbox" });
  recipients.append(label("Select all linked students", all));
  const entries = students.map(student => {
    const checkbox = field("", { type: "checkbox" });
    recipients.append(label(student.greetingName ? `${student.greetingName} (@${student.username})` : student.username, checkbox));
    return [student.id, checkbox];
  });
  const count = liveStatus();
  const status = liveStatus();
  const send = saveButton("Review and send");
  const confirmTitle = el("h2", "Send this message?");
  const confirmText = el("p");
  const dialog = el("dialog", undefined, "account-dialog");
  dialog.setAttribute("aria-label", "Confirm sending coach message");
  let proposal, pending = false, preparing = false, retryId;
  const cancel = button("Cancel", () => dialog.close());
  const confirm = button("Send message", async () => {
    if (pending || !proposal) return;
    pending = true;
    const request = proposal;
    retryId = request.id;
    const locked = [...form.elements];
    const enabled = locked.filter(control => !control.disabled);
    enabled.forEach(control => control.disabled = true);
    cancel.disabled = confirm.disabled = true;
    confirmText.textContent = "Uploading and sending…";
    try {
      const result = await submitCoachMessage(request.id, request);
      if (result.state === "failed") {
        retryId = undefined;
        status.textContent = result.error || "Couldn’t send this message.";
      } else {
        status.textContent = result.state === "sent" ? `Sent to ${result.delivered} student${result.delivered === 1 ? "" : "s"}.`
          : "Message queued. Check Sent messages for its status.";
        form.reset();
        retryId = undefined;
        files.setCustomValidity("");
      }
      dialog.close();
      void sent.load();
    } catch {
      status.textContent = "Couldn’t confirm sending. Review and retry the same draft without creating a second message.";
      dialog.close();
    } finally {
      pending = false;
      enabled.forEach(control => control.disabled = false);
      cancel.disabled = confirm.disabled = false;
      sync();
    }
  });
  const actions = el("div", undefined, "trainer-row-actions");
  actions.append(cancel, confirm);
  dialog.append(confirmTitle, confirmText, actions);
  dialog.addEventListener("cancel", event => { if (pending) event.preventDefault(); });

  function sync() {
    const checked = entries.filter(([, input]) => input.checked).length;
    all.checked = checked > 0 && checked === entries.length;
    all.indeterminate = checked > 0 && !all.checked;
    send.disabled = !checked;
    count.textContent = `${checked} student${checked === 1 ? "" : "s"} selected`;
  }
  all.addEventListener("change", () => {
    for (const [, input] of entries) input.checked = all.checked;
    sync();
  });
  recipients.addEventListener("change", sync);
  form.addEventListener("input", () => { if (!pending) retryId = undefined; });
  form.addEventListener("change", () => { if (!pending) retryId = undefined; });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const selected = entries.filter(([, input]) => input.checked).map(([id]) => id);
    if (!selected.length || preparing || pending) return;
    const input = { id: retryId ?? crypto.randomUUID(), title: title.value, body: body.value,
      photos: [...files.files], audience: all.checked ? "all" : "selected", selected: all.checked ? [] : selected };
    preparing = true;
    const enabled = [...form.elements].filter(control => !control.disabled);
    enabled.forEach(control => control.disabled = true);
    status.textContent = input.photos.length ? "Preparing photos…" : "";
    try {
      proposal = { ...await prepareCoachMessage(input), id: input.id };
      if (!content.isConnected) return;
      status.textContent = "";
      confirmText.textContent = `Send to ${input.audience === "all" ? "all " : ""}${selected.length} linked student${selected.length === 1 ? "" : "s"}?`;
      dialog.showModal();
    } catch (error) {
      status.textContent = error.message;
    } finally {
      enabled.forEach(control => control.disabled = false);
      preparing = false;
      sync();
    }
  });
  all.disabled = !entries.length;
  sync();
  form.append(recipients, count, label("Title", title), label("Message", body),
    label("Photos (optional, up to 3)", files), el("p", "JPG, PNG or WebP. Larger photos are resized to 1 MB or less before upload.", "trainer-hint"), send, status);
  if (!entries.length) compose.append(el("p", "Link at least one student before sending a message."));
  compose.append(form, dialog);
  const sent = pageList(readSentMessages, item => {
    const row = el("article", undefined, "diet-panel");
    const summary = item.state === "sent" ? `Sent to ${item.delivered} student${item.delivered === 1 ? "" : "s"}`
      : item.state === "failed" ? item.error || "Not sent" : "Sending";
    row.append(el("h3", item.title), el("p", summary + " · " + dateFormat.format(item.createdAt), "trainer-hint"));
    return row;
  }, "No messages sent yet.");
  const history = panel("Sent messages");
  history.append(button("Refresh sent messages", () => sent.load()), sent.body);
  content.append(compose, history);
  void sent.load();
}

export function studentInbox(target) {
  const section = panel("Messages from your trainer");
  const dialog = el("dialog", undefined, "account-dialog");
  dialog.setAttribute("aria-label", "Trainer message");
  const details = el("div");
  dialog.append(details, button("Close", () => dialog.close()));
  let opened = 0;
  const urls = [];
  dialog.addEventListener("close", () => {
    opened += 1;
    for (const url of urls.splice(0)) URL.revokeObjectURL(url);
  });

  async function open(item, trigger) {
    const version = ++opened;
    if (!dialog.open) dialog.showModal();
    details.replaceChildren(el("p", "Opening message…"));
    try {
      const message = await readCoachDelivery(item.id);
      if (!dialog.open || opened !== version) return;
      details.replaceChildren(el("h2", message.title),
        el("p", `${message.sender} · ${dateFormat.format(message.sentAt)}`, "trainer-hint"), privateText(message.body));
      if (message.readAt === null) void acknowledgeDelivery(item.id).then(() => {
        item.readAt = Date.now();
        trigger.textContent = message.title;
      }).catch(() => undefined);
      for (let slot = 0; slot < message.photoCount; slot++) {
        const placeholder = el("div");
        const loading = liveStatus();
        placeholder.append(loading);
        details.append(placeholder);
        async function loadPhoto() {
          if (!dialog.open || opened !== version) return;
          loading.textContent = `Loading photo ${slot + 1}…`;
          placeholder.replaceChildren(loading);
          try {
            const blob = await readDeliveryPhoto(message, String(slot));
            if (!dialog.open || opened !== version) return;
            const url = URL.createObjectURL(blob);
            urls.push(url);
            const image = el("img");
            image.src = url;
            image.alt = `Photo ${slot + 1} attached by your trainer`;
            image.style.maxWidth = "100%";
            placeholder.replaceWith(image);
          } catch {
            if (!dialog.open || opened !== version) return;
            loading.textContent = `Couldn’t load photo ${slot + 1}.`;
            placeholder.append(button(`Retry photo ${slot + 1}`, loadPhoto));
          }
        }
        void loadPhoto();
      }
    } catch {
      if (opened === version) details.replaceChildren(el("p", "Couldn’t open the message. Try again."));
    }
  }
  const page = pageList(readReceivedMessages, item => {
    const entry = el("article", undefined, "diet-panel");
    const trigger = button((item.readAt === null ? "Unread · " : "") + item.title, () => open(item, trigger));
    trigger.setAttribute("aria-haspopup", "dialog");
    entry.append(trigger, el("p", item.sender + " · " + dateFormat.format(item.sentAt), "trainer-hint"));
    return entry;
  }, "No messages from your trainer yet.");
  section.append(page.body, dialog);
  target.replaceChildren(section);
  return () => page.load();
}

export { subscribeUnread } from "../application/direct_messages.js?v=direct-messages-2";
