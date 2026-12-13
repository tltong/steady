const daysPerWeek = 7;
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
});
export function malaysiaDate(now) {
    const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}
function utcDate(date) {
    return new Date(`${date}T00:00:00Z`);
}
export function addDays(date, days) {
    const result = utcDate(date);
    result.setUTCDate(result.getUTCDate() + days);
    return result.toISOString().slice(0, 10);
}
export function mondayOf(date) {
    return addDays(date, -((utcDate(date).getUTCDay() + 6) % daysPerWeek));
}
export function datesOfWeek(monday) {
    return Array.from({ length: daysPerWeek }, (_, index) => addDays(monday, index));
}
export function isPlanMonday(date, firstMonday) {
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < firstMonday)
        return false;
    const parsed = utcDate(date);
    return Number.isFinite(parsed.getTime()) &&
        parsed.getUTCDay() === 1 &&
        parsed.toISOString().slice(0, 10) === date;
}
export function planCalendar(now) {
    const today = malaysiaDate(now);
    const monday = mondayOf(today);
    const firstMonday = addDays(monday, daysPerWeek);
    const firstStartMonday = today === monday ? monday : firstMonday;
    const refreshIn = Date.parse(`${addDays(today, 1)}T00:00:00+08:00`) - now.getTime();
    return { today, monday, firstMonday, firstStartMonday, refreshIn };
}
export function nextLevelId(levelId, order) {
    return order[order.indexOf(levelId) + 1] ?? levelId;
}
