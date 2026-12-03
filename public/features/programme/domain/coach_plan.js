import { malaysiaDate } from "./diet-calendar.js";
import { effectiveCoachPlan, versionAt } from "./timeline.js";
export function coachGate(versions, link, start, monday, firstMonday) {
    if (!link || effectiveCoachPlan(versionAt(versions, monday), monday))
        return null;
    const upcoming = versionAt(versions, firstMonday);
    const hasStartedDefault = Boolean(start && start <= malaysiaDate(new Date(link.startedAt)));
    if (upcoming?.week === firstMonday && upcoming.linkId === link.id && upcoming.definition) {
        return { state: hasStartedDefault ? "paused" : "coach-scheduled", start: upcoming.week, planName: upcoming.planName };
    }
    return hasStartedDefault ? null : { state: "waiting" };
}
export function firstCoachWeek(versions, monday) {
    const current = effectiveCoachPlan(versionAt(versions, monday), monday);
    return current && versions.find(version => version.linkId === current.linkId &&
        version.week <= monday && effectiveCoachPlan(version, version.week));
}
