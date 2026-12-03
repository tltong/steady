import { openAccountPage } from "/features/account/account_module.js";

try {
  if (await openAccountPage("coach")) await import("../../components/coach_dashboard.js?v=profile-76579f4");
} catch {
  const error = document.querySelector("#trainer-error");
  error.textContent = "Couldn’t open your coach dashboard. Reload to try again.";
  error.hidden = false;
}
