import { accountAction, getAccount } from "../features/account/account_module.js";
import { adminLevels } from "../features/admin/admin_module.js";
import { calorieReview } from "../features/calorie_review/calorie_review_module.js?v=dashboard-reads-1";
import { readCoachLink } from "../features/coach_links/coach_links_module.js";
import { changeCoachMedia } from "../features/coach_media/coach_media_module.js?v=coach-plans-1";
import { coachMessages } from "../features/coach_messages/coach_messages_module.js?v=dashboard-reads-1";
import { trainer } from "../features/coaches/coaches_module.js?v=custom-workouts-1";
import { calorieReviewDiet, datesOfWeek, planCalendar, programme, progress, weight, welcome } from "../features/programme/programme_module.js?v=dashboard-reads-1";

async function perform(path, method, body, query) {
  switch (path) {
    case "/api/account": {
      const account = await getAccount();
      return account ? { ...account, coachLinked: Boolean(await readCoachLink(account.id)) } : { username: null };
    }
    case "/api/diet":
    case "/api/exercise": return programme(path.slice(5), body);
    case "/api/progress": return progress();
    case "/api/coach-moments": return coachMessages(method, query, body);
    case "/api/trainer": return trainer(query, body);
    case "/api/weight": return weight(body);
    case "/api/welcome": return welcome(body);
    case "/api/calorie-reviews":
    case "/api/calorie-reviews/draft": {
      const now = new Date();
      const calendar = planCalendar(now);
      return calorieReview({ ...calendar, days: datesOfWeek(calendar.monday) }, body, path.endsWith("/draft"), {
        loadDiet: (uid, options) => calorieReviewDiet(uid, now, options),
        loadWeights: async () => (await weight()).entries,
      });
    }
    case "/admin/levels": return adminLevels(query.get("type") === "exercise" ? "exercise" : "diet", body);
    default:
      if (path.startsWith("/api/account/")) return accountAction(path.split("/").at(-1), body);
      if (path.startsWith("/api/trainer-media/")) {
        const [, , , uid, slot] = path.split("/");
        return changeCoachMedia(uid, slot, method, body, query.get("generate") === "1");
      }
      throw Object.assign(new Error("This action is unavailable."), { status: 404 });
  }
}

export async function requestSteady(path, options = {}) {
  const url = new URL(path, location.origin);
  const { body, method = "GET" } = options ?? {};
  try {
    const data = await perform(url.pathname, method, typeof body === "string" ? JSON.parse(body) : body, url.searchParams);
    return Response.json(data ?? {});
  } catch (error) {
    const unavailable = error.code === "permission-denied";
    const offline = ["unavailable", "deadline-exceeded"].includes(error.code);
    const message = unavailable ? "You don’t have access to that action."
      : offline ? "Couldn’t connect. Please try again." : error.message || "Couldn’t complete that request.";
    return Response.json({ error: message }, { status: error.status ?? (unavailable ? 403 : offline ? 503 : 400) });
  }
}
