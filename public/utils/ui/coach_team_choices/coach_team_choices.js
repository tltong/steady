import { el, field } from "../controls/controls.js";

const teams = [
  { id: "oppa", name: "Oppa coaches", photo: "/assets/steady-coaches.webp" },
  { id: "noona", name: "Noona coaches", photo: "/assets/steady-noona-coaches.webp" },
];

export function coachTeamOptions(selected) {
  const options = el("div", undefined, "coach-team-options");
  for (const { id, name, photo } of teams) {
    const input = field(id, { type: "radio", name: "coachTeam", defaultChecked: id === selected, required: true });
    const image = el("img");
    Object.assign(image, { alt: "", width: 1320, height: 880, loading: "lazy", decoding: "async" });
    image.src = photo;
    const caption = el("span", undefined, "coach-team-name");
    caption.append(input, name);
    const option = el("label");
    option.append(image, caption);
    options.append(option);
  }
  return options;
}
