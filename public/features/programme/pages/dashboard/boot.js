import { openAccountPage } from "/features/account/account_module.js";
import { readCoachLink } from "/features/coach_links/coach_links_module.js";

try {
  const account = await openAccountPage("dashboard");
  if (account) {
    document.body.dataset.admin = String(account.admin);
    document.body.dataset.coachLinked = String(Boolean(await readCoachLink(account.id)));
    document.querySelector("#edit-greeting-name").dataset.greetingName = account.greetingName;
    await import("./dashboard.js?v=calorie-retry-1");
  }
} catch {
  const error = document.querySelector("#dashboard-error");
  error.textContent = "Couldn’t open your plan. Reload to try again.";
  error.hidden = false;
}
