import { coachCommentLimit } from "../domain/coach_comments.js";

function node(tag, text) {
  const item = document.createElement(tag);
  if (text) item.textContent = text;
  return item;
}

export function coachCommentSection({ load, save }) {
  const section = node("section");
  section.append(node("h3", "Coach’s comment"));
  const content = node("div");
  section.append(content);

  async function render() {
    const status = node("p", "Loading coach’s comment…");
    status.setAttribute("role", "status");
    content.replaceChildren(status);
    try {
      const { text, editable } = await load();
      if (!editable || !save) {
        const message = node("p", text || "No coach comment yet.");
        message.style.whiteSpace = "pre-wrap";
        message.style.overflowWrap = "anywhere";
        content.replaceChildren(message);
        return;
      }
      const form = node("form");
      form.className = "trainer-form";
      const label = node("label", "Comment for this report");
      label.className = "trainer-field";
      const input = node("textarea");
      input.value = text;
      input.maxLength = coachCommentLimit;
      input.rows = 4;
      input.required = true;
      label.append(input);
      const submit = node("button", "Save comment");
      submit.type = "submit";
      submit.className = "account-button";
      status.textContent = "";
      form.append(label, submit, status);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = input.disabled = true;
        status.textContent = "Saving…";
        try {
          input.value = await save(input.value);
          status.textContent = "Comment saved.";
        } catch {
          status.textContent = "Couldn’t save the comment. Your draft is still here.";
        } finally {
          submit.disabled = input.disabled = false;
        }
      });
      content.replaceChildren(form);
    } catch {
      status.textContent = "Couldn’t load the coach comment.";
      const retry = node("button", "Retry");
      retry.type = "button";
      retry.className = "account-button";
      retry.addEventListener("click", render);
      content.append(retry);
    }
  }

  void render();
  return section;
}
