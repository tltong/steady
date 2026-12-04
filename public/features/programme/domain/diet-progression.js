import { addDays, datesOfWeek, mondayOf, nextLevelId } from "./diet-calendar.js";
export function rulesForDietLevel(definition, levelId) {
    return definition.levels.slice(0, definition.ids.indexOf(levelId) + 1).flat();
}
export function checkedDietRules(day, rules) {
    const checks = day?.checkedRules;
    if (checks)
        return rules.filter(rule => Object.hasOwn(checks, rule.code)).map(rule => rule.code);
    return day?.completed ? rules.map(rule => rule.code) : [];
}
export function dietWeekScore(week, rules, days, threshold = 80) {
    const dates = datesOfWeek(week);
    const total = dates.length * Math.max(1, rules.length);
    const completed = dates.reduce((sum, date) => {
        const day = days.get(date);
        return sum + (rules.length ? checkedDietRules(day, rules).length : Number(day?.completed ?? false));
    }, 0);
    return { completed, total, required: Math.ceil(total * threshold / 100) };
}
export function currentDietLevel(start, currentMonday, days, levelsAt, initialId = 1) {
    let levelId = initialId;
    let clearedLevel;
    const recordedWeeks = new Set([...days.keys()].sort().map(mondayOf));
    for (const week of recordedWeeks) {
        if (week >= currentMonday)
            break;
        if (week < start)
            continue;
        const definition = levelsAt(week);
        if (levelId === definition.ids.at(-1))
            break;
        const score = dietWeekScore(week, rulesForDietLevel(definition, levelId), days);
        if (score.completed >= score.required) {
            const nextWeek = addDays(week, 7);
            if (nextWeek === currentMonday)
                clearedLevel = definition.ids.indexOf(levelId) + 1;
            levelId = nextLevelId(levelId, levelsAt(nextWeek).ids);
        }
    }
    return { levelId, clearedLevel };
}
