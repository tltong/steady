import { addDays, nextLevelId } from "./diet-calendar.js";
export function usesAssignedWorkouts(goal) {
    return Array.isArray(goal.workouts);
}
export function oppaWorkoutsWithoutSquatSessions(workouts) {
    return workouts.filter(workout => workout.category !== "strength" || !(/^squat sessions?$/i.test(workout.name.trim()) ||
        workout.instructions === "A standalone squat set counts as a session." ||
        workout.instructions === "Do your squats during a workout."));
}
export function exerciseWorkoutsForEditor(level) {
    return usesAssignedWorkouts(level) ? oppaWorkoutsWithoutSquatSessions(level.workouts) : [{
            id: crypto.randomUUID(), name: "Workout sessions", category: "cardio", minutes: level.workoutMinutes,
            times: level.workouts, link: "", instructions: "",
        }];
}
export const exerciseGoals = [
    { steps: 5000, workoutMinutes: 5, workouts: 2, squatSessions: 2, walkMinutes: 0 },
    { steps: 7000, workoutMinutes: 10, workouts: 2, squatSessions: 2, walkMinutes: 3 },
    { steps: 8000, workoutMinutes: 20, workouts: 2, squatSessions: 3, walkMinutes: 5 },
    { steps: 10000, workoutMinutes: 30, workouts: 2, squatSessions: 3, walkMinutes: 10 },
];
export const emptyExerciseWeek = {
    steps: 0, walks: 0, workouts: 0, squatSessions: 0,
};
const everyDay = 0b1111111;
export function countMarkedDays(mask) {
    let count = 0;
    for (let index = 0; index < 7; index += 1)
        count += Number(Boolean(mask & (1 << index)));
    return count;
}
export function exerciseTargetDays(percent) {
    return Math.ceil(7 * percent / 100);
}
export function requiredStepDays({ stepDays, stepTarget }) {
    return stepDays ?? exerciseTargetDays(stepTarget ?? 100);
}
export function currentExerciseLevel(start, monday, weeks, goalsAt, initialId = 1) {
    let levelId = initialId;
    const recordedWeeks = [...weeks.keys()].sort();
    for (const week of recordedWeeks) {
        if (week >= monday)
            break;
        if (week < start)
            continue;
        const record = weeks.get(week);
        const { ids, levels } = goalsAt(week);
        if (levelId === ids.at(-1))
            break;
        const goal = levels[ids.indexOf(levelId)];
        if (countMarkedDays(record.steps) >= requiredStepDays(goal) &&
            (!goal.walkMinutes || record.walks === everyDay) &&
            record.workouts >= goal.workouts && record.squatSessions >= (goal.squatSessions ?? 0)) {
            levelId = nextLevelId(levelId, goalsAt(addDays(week, 7)).ids);
        }
    }
    return levelId;
}
