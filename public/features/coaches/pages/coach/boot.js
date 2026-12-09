import { openAccountPage } from "/features/account/account_module.js?v=fast-session-1";

try {
  const account = await openAccountPage("coach");
  if (account) {
    const { startCoachDashboard } = await import("../../components/coach_dashboard.js?v=optional-workout-photos-1");
    startCoachDashboard(account);
  }
} catch {
  const error = document.querySelector("#trainer-error");
  error.textContent = "Couldn’t open your coach dashboard. Reload to try again.";
  error.hidden = false;
}
