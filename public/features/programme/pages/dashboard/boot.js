import { openAccountPage } from "/features/account/account_module.js?v=fast-session-1";

try {
  const account = await openAccountPage("dashboard");
  if (account) {
    document.body.dataset.admin = String(account.admin);
    document.querySelector("#edit-greeting-name").dataset.greetingName = account.greetingName;
    const { initializeDashboard } = await import("./dashboard.js?v=combined-calorie-reviews-1");
    initializeDashboard(account);
  }
} catch {
  document.querySelector("#diet-loading").hidden = true;
  const error = document.querySelector("#dashboard-error");
  error.textContent = "Couldn’t open your plan. Reload to try again.";
  error.hidden = false;
}
