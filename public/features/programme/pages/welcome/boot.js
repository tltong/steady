import { openAccountPage } from "/features/account/account_module.js?v=fast-session-1";

try {
  const account = await openAccountPage("welcome");
  if (account) {
    document.body.dataset.coachTeam = account.coachTeam;
    await import("./welcome.js?v=coach-intro-1");
  }
} catch {
  document.querySelector("main").prepend(Object.assign(document.createElement("p"), {
    role: "alert", textContent: "Couldn’t open your welcome guide. Reload to try again.",
  }));
}
