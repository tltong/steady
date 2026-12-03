import { addDays, datesOfWeek, nextLevelId } from "./diet-calendar.js";
import { checkedDietRules, dietWeekScore, rulesForDietLevel } from "./diet-progression.js";
import { countMarkedDays, emptyExerciseWeek, exerciseTargetDays, oppaWorkoutsWithoutSquatSessions, requiredStepDays, usesAssignedWorkouts } from "./exercise-goals.js";
export function versionAt(versions, week) {
    return versions.findLast(version => version.week <= week);
}
export function effectiveCoachPlan(version, week) {
    return version?.definition && (!version.returnWeek || week < version.returnWeek) ? version : undefined;
}
export function resumeTimeline(start, through, versions, oppaChanges, oppaAt, oppaPassed, customPassed) {
    const history = [];
    let oppaCompletion;
    let customCompletion;
    let oppaId = 1;
    let oppaAdvance = false;
    let customId;
    let customAdvance = false;
    let lastCustomPosition = 0;
    let activeVersion;
    let activeLevels;
    let pendingStartingLevel;
    let versionIndex = 0;
    const overrides = new Map(oppaChanges.map(change => [change.week, change.level]));
    for (let week = start; week <= through; week = addDays(week, 7)) {
        let versionChanged = false;
        let startNewPlan = false;
        const priorLink = activeVersion?.linkId;
        while (versionIndex < versions.length && versions[versionIndex].week <= week) {
            const next = versions[versionIndex++];
            if (next.linkId !== activeVersion?.linkId || !next.definition)
                pendingStartingLevel = undefined;
            // Older placements predate the explicit choice between applying and editing.
            const legacyReplacement = next.startingLevel && (activeVersion?.planName !== next.planName ||
                !activeLevels?.some(level => level.id === next.startingLevel));
            startNewPlan ||= next.newPlan ?? Boolean(legacyReplacement);
            if (next.startingLevel)
                pendingStartingLevel = next.startingLevel;
            activeVersion = next;
            versionChanged = true;
        }
        const oppa = oppaAt(week);
        if (oppaAdvance)
            oppaId = nextLevelId(oppaId, oppa.ids);
        oppaAdvance = false;
        const override = overrides.get(week);
        if (override !== undefined && oppa.ids.includes(override))
            oppaId = override;
        const previous = history.at(-1);
        if (activeVersion?.definition && (!activeVersion.returnWeek || week < activeVersion.returnWeek)) {
            if (versionChanged) {
                activeLevels = JSON.parse(activeVersion.definition);
                if (startNewPlan || priorLink !== activeVersion.linkId || !customId)
                    customCompletion = undefined;
                if (startNewPlan || pendingStartingLevel || priorLink !== activeVersion.linkId || !customId) {
                    customId = pendingStartingLevel ?? activeLevels[0].id;
                    customAdvance = false;
                }
            }
            pendingStartingLevel = undefined;
            const levels = activeLevels;
            const priorIndex = levels.findIndex(level => level.id === customId);
            const index = priorIndex < 0 ? Math.min(lastCustomPosition, levels.length - 1)
                : Math.min(priorIndex + Number(customAdvance), levels.length - 1);
            customId = levels[index].id;
            lastCustomPosition = index;
            const passed = customPassed(week, levels, index);
            const hasNextLevel = index < levels.length - 1;
            if (hasNextLevel || customCompletion?.id !== customId)
                customCompletion = undefined;
            const completedWeek = customCompletion?.week ?? null;
            const finalCleared = passed && !hasNextLevel && !completedWeek;
            if (finalCleared)
                customCompletion = { id: customId, week };
            const clearedLevel = !startNewPlan && (customAdvance && priorIndex >= 0 && priorIndex !== index ||
                completedWeek && previous?.week === completedWeek) ? previous?.level : undefined;
            customAdvance = passed && hasNextLevel;
            history.push({ week, level: index + 1, hasNextLevel, id: customId, passed, clearedLevel, levelCount: levels.length,
                completedWeek, finalCleared, custom: { source: { trainerId: activeVersion.trainerId, revision: activeVersion.revision, planName: activeVersion.planName }, levels } });
        }
        else {
            customId = undefined;
            customCompletion = undefined;
            customAdvance = false;
            lastCustomPosition = 0;
            activeLevels = undefined;
            pendingStartingLevel = undefined;
            const index = Math.max(0, oppa.ids.indexOf(oppaId));
            oppaId = oppa.ids[index];
            const passed = oppaPassed(week, oppa.levels[index], oppaId);
            const hasNextLevel = index < oppa.ids.length - 1;
            if (hasNextLevel || oppaCompletion?.id !== oppaId)
                oppaCompletion = undefined;
            const completedWeek = oppaCompletion?.week ?? null;
            const finalCleared = passed && !hasNextLevel && !completedWeek;
            if (finalCleared)
                oppaCompletion = { id: oppaId, week };
            const clearedLevel = previous && !previous.custom && override === undefined && ((previous.passed && previous.hasNextLevel && previous.id !== oppaId) ||
                (completedWeek === previous.week && previous.id === oppaId)) ? previous.level : undefined;
            oppaAdvance = passed && hasNextLevel;
            history.push({ week, level: index + 1, hasNextLevel, id: oppaId, passed,
                oppa: oppa.levels[index], clearedLevel, levelCount: oppa.ids.length, completedWeek, finalCleared });
        }
    }
    return history;
}
export function trainerDietRules(levels, index) {
    return levels.slice(0, index + 1).flatMap(level => level.rules);
}
export function dietTimeline(start, through, checks, oppaAt, versions, overrides) {
    const days = new Map(checks.map(day => [day.date, day]));
    const score = (week, rules, target = 80) => dietWeekScore(week, rules, days, target);
    const timeline = resumeTimeline(start, through, versions, overrides, oppaAt, (week, _rules, id) => {
        const { completed, required } = score(week, rulesForDietLevel(oppaAt(week), id));
        return completed >= required;
    }, (week, levels, index) => {
        const { completed, required } = score(week, trainerDietRules(levels, index), levels[index].threshold);
        return completed >= required;
    });
    return timeline.map(frame => {
        const target = frame.custom?.levels[frame.level - 1].threshold ?? 80;
        const rules = frame.custom ? trainerDietRules(frame.custom.levels, frame.level - 1)
            : rulesForDietLevel(oppaAt(frame.week), Number(frame.id));
        return {
            week: frame.week, level: frame.level, levelId: frame.id, hasNextLevel: frame.hasNextLevel,
            clearedLevel: frame.clearedLevel, levelCount: frame.levelCount,
            completedWeek: frame.completedWeek, finalCleared: frame.finalCleared, rules, target, trainer: frame.custom?.source,
            weeklyProgress: score(frame.week, rules, target),
            days: datesOfWeek(frame.week).map(date => ({
                date, checked: days.get(date)?.completed ?? false, checkedRules: checkedDietRules(days.get(date), rules),
            })),
        };
    });
}
const everyDay = 127;
export function exerciseTimeline(plan, through, checks, recordedWorkouts, oppaAt, versions, overrides) {
    const weeks = new Map(checks.map(week => [week.week, week]));
    const logged = new Map();
    for (const row of recordedWorkouts) {
        const entries = logged.get(row.week) ?? [];
        entries.push(row);
        logged.set(row.week, entries);
    }
    const workoutSessions = (week, id, times) => (logged.get(week) ?? []).filter(row => row.workout === id && row.session <= times);
    const completedWorkouts = (week, workouts) => workouts.every(workout => workoutSessions(week, workout.id, workout.times).length >= workout.times);
    const timeline = resumeTimeline(plan.startDate, through, versions, overrides, oppaAt, (week, goal) => {
        const log = weeks.get(week) ?? emptyExerciseWeek;
        const stepsMet = !goal.steps || countMarkedDays(log.steps) >= requiredStepDays(goal);
        if (usesAssignedWorkouts(goal)) {
            return Boolean(goal.steps || goal.workouts.length) && stepsMet && completedWorkouts(week, goal.workouts);
        }
        return stepsMet && (!goal.walkMinutes || log.walks === everyDay) &&
            log.workouts >= goal.workouts && log.squatSessions >= (goal.squatSessions ?? 0);
    }, (week, levels, index) => {
        const level = levels[index];
        const log = weeks.get(week) ?? emptyExerciseWeek;
        return (!level.steps || countMarkedDays(log.steps) >= requiredStepDays(level)) &&
            (!level.walkMinutes || countMarkedDays(log.walks) >= exerciseTargetDays(level.walkTarget)) &&
            completedWorkouts(week, level.workouts);
    });
    return timeline.map(frame => {
        const record = weeks.get(frame.week) ?? emptyExerciseWeek;
        const level = frame.custom?.levels[frame.level - 1];
        const builtIn = frame.oppa && usesAssignedWorkouts(frame.oppa) ? frame.oppa : undefined;
        const workoutPlan = level ?? builtIn;
        return {
            week: frame.week, level: frame.level, levelId: frame.id, hasNextLevel: frame.hasNextLevel, completed: frame.passed,
            clearedLevel: frame.clearedLevel, levelCount: frame.levelCount,
            completedWeek: frame.completedWeek, finalCleared: frame.finalCleared,
            goal: frame.oppa && !usesAssignedWorkouts(frame.oppa)
                ? { ...frame.oppa, stepDays: requiredStepDays(frame.oppa) } : undefined,
            trainer: frame.custom?.source,
            customExercise: workoutPlan && {
                steps: workoutPlan.steps, stepDays: workoutPlan.steps ? requiredStepDays(workoutPlan) : 0,
                walkMinutes: level?.walkMinutes ?? 0, walkDays: level?.walkMinutes ? exerciseTargetDays(level.walkTarget) : 0,
                workouts: (builtIn ? oppaWorkoutsWithoutSquatSessions(builtIn.workouts) : workoutPlan.workouts).map(workout => ({
                    ...workout, sessions: workoutSessions(frame.week, workout.id, workout.times).map(({ session, date }) => ({ session, date })),
                })),
            },
            days: datesOfWeek(frame.week).map((date, index) => ({
                date, steps: Boolean(record.steps & (1 << index)), walks: Boolean(record.walks & (1 << index)),
            })),
            counts: { workouts: record.workouts },
        };
    });
}
export function inMaintenance(diet, exercise) {
    return Boolean(diet?.completedWeek && exercise?.completedWeek);
}
