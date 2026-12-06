import { openAccountPage } from "/features/account/account_module.js";

try {
  const account = await openAccountPage("dashboard");
  if (account) {
    document.body.dataset.admin = String(account.admin);
    document.querySelector("#edit-greeting-name").dataset.greetingName = account.greetingName;
    const { initializeDashboard } = await import("./dashboard.js?v=meal-review-details-1");
    initializeDashboard(account.id);
  }
} catch {
  const error = document.querySelector("#dashboard-error");
  error.textContent = "Couldn’t open your plan. Reload to try again.";
  error.hidden = false;
}
