export function el(tag, text, className = "") {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function panel(title, className = "diet-panel trainer-panel") {
  const section = el("section", undefined, className);
  if (title) section.append(el("h2", title));
  return section;
}

export function link(text, href, className = "") {
  const anchor = el("a", text, className);
  anchor.href = href;
  return anchor;
}

export function btn(text, action, className = "account-button") {
  const button = el("button", text, className);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

export function saveButton(text) {
  const button = el("button", text, "button");
  button.type = "submit";
  return button;
}

export function label(text, input) {
  const node = el("label", text, "trainer-field");
  node.append(input);
  return node;
}

export function field(value, attrs = {}) {
  const input = el("input");
  Object.assign(input, attrs, { value });
  return input;
}

export function feedback(notice, errorMessage) {
  function message(text = "") {
    notice.textContent = text;
    notice.hidden = !text;
  }

  function showError(text = "") {
    errorMessage.textContent = text;
    errorMessage.hidden = !text;
  }

  async function run(label, task, control) {
    if (control?.disabled) return false;
    if (control) control.disabled = true;
    showError();
    message(label);
    try {
      await task();
      if (notice.textContent === label) message("");
      return true;
    } catch (error) {
      message("");
      showError(error instanceof TypeError ? "Couldn’t connect. Please try again." : error.message);
      return false;
    } finally {
      if (control) control.disabled = false;
    }
  }

  return { message, showError, run };
}
