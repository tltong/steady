import content from "../config/content.json" with { type: "json" };
function rotationIndex(key, size) {
    let hash = 0;
    for (const character of key)
        hash = (Math.imul(hash, 31) + character.charCodeAt(0)) | 0;
    return (hash >>> 0) % size;
}
export function messageFor(team, role, kind, day, id) {
    const pool = content.photos[team][role][kind === "welcome" ? "morning" : "endearing"];
    const weekday = (date) => new Date(date + "T00:00:00Z").getUTCDay();
    const dated = content.quotes.filter(quote => quote.date === day);
    const sameWeekday = content.quotes.filter(quote => weekday(quote.date) === weekday(day));
    const choices = dated.length ? dated : sameWeekday.length ? sameWeekday : content.quotes;
    if (!pool.length || !choices.length)
        return null;
    const field = kind === "welcome" ? "morning" : team === "oppa" ? "forWoman" : "forMan";
    const primary = choices[rotationIndex(id + day, choices.length)][field];
    const alternatives = kind === "exercise" ? sameWeekday.filter(quote => quote[field] !== primary) : [];
    const quote = alternatives.length ? alternatives[rotationIndex(id + day + kind, alternatives.length)][field] : primary;
    return { kind, role, team, photo: pool[rotationIndex(id + day + kind, pool.length)], quote };
}
