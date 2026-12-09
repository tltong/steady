import content from "../config/content.json?v=morning-coaches-1" with { type: "json" };
function rotationIndex(key, size) {
    let hash = 0;
    for (const character of key)
        hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
    return (hash >>> 0) % size;
}
function coachPhoto(team, role, kind, day, id, savedPhoto) {
    // The catalogue follows the coach shown in each image, even where the filename uses the other team's name.
    const pool = content.photos[team]?.[role]?.[kind === "welcome" ? "morning" : "endearing"];
    if (!pool?.length || pool.includes(savedPhoto)) return savedPhoto;
    return pool[rotationIndex(id + day + kind, pool.length)];
}

export function withCoachTeamPhoto(message, day, id) {
    if (message.kind === "level-up") return message;
    const { kind, team, role, photo } = message;
    return { ...message, photo: coachPhoto(team, role, kind, day, id, photo) };
}

export function messageFor(team, role, kind, day, id) {
    const photo = coachPhoto(team, role, kind, day, id);
    if (photo && kind === "welcome" && role === "exercise") {
        const messages = content.exerciseMorning;
        return { kind, role, team, photo, quote: messages[rotationIndex(id + day, messages.length)] };
    }
    const weekday = (date) => new Date(date + "T00:00:00Z").getUTCDay();
    const dated = content.quotes.filter(quote => quote.date === day);
    const sameWeekday = content.quotes.filter(quote => weekday(quote.date) === weekday(day));
    const choices = dated.length ? dated : sameWeekday.length ? sameWeekday : content.quotes;
    if (!photo || !choices.length)
        return null;
    const field = kind === "welcome" ? "morning" : team === "oppa" ? "forWoman" : "forMan";
    const primary = choices[rotationIndex(id + day, choices.length)][field];
    const alternatives = kind === "exercise" ? sameWeekday.filter(quote => quote[field] !== primary) : [];
    const quote = alternatives.length ? alternatives[rotationIndex(id + day + kind, alternatives.length)][field] : primary;
    return { kind, role, team, photo, quote };
}
