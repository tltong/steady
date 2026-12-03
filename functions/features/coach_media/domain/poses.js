const trainerPoses = {
    ready: {
        name: "Getting started",
        purpose: "Welcome a student who is about to start their plan and help the first step feel approachable.",
        direction: "Give the coach a warm, relaxed smile, open shoulders, and a small open-handed greeting at shoulder height, palm facing the camera.",
    },
    building: {
        name: "First check-ins",
        purpose: "Recognise a student’s first few check-ins and encourage them to build on those small wins.",
        direction: "Show a pleased, approving smile with slightly raised eyebrows and one clear thumbs-up held close to the chest.",
    },
    "on-track": {
        name: "On pace",
        purpose: "Reassure a student who is meeting expectations for this point in the week that their routine is working.",
        direction: "Capture a small approving nod with the chin slightly lowered, a calm half-smile, relaxed shoulders, and hands lightly clasped at the waist.",
    },
    ahead: {
        name: "Ahead of pace",
        purpose: "Recognise a student who has made more progress than expected at this point in the week and encourage them to keep their momentum.",
        direction: "Show a bright, confident grin, a slight forward lean, and one open palm angled upward and forward at chest height in an encouraging gesture.",
    },
    behind: {
        name: "Falling behind",
        purpose: "Give a student who has fallen below their expected pace a firm, respectful nudge to act on their next check-in.",
        direction: "Use a stern, focused expression with direct eye contact, a slightly furrowed brow and closed lips. Keep the coach upright with a deliberate palm-down gesture at chest height. The expression should be composed, without anger or contempt.",
    },
    regroup: {
        name: "Getting back on track",
        purpose: "Help a student who has missed recent check-ins feel comfortable returning and taking one manageable step today.",
        direction: "Show a soft, sympathetic smile, a slight head tilt, and one relaxed hand over the heart. Keep the free shoulder relaxed and the posture patient and reassuring.",
    },
    celebrate: {
        name: "Weekly target reached",
        purpose: "Celebrate a student who has reached their weekly target and recognise the effort that got them there.",
        direction: "Capture a joyful open smile, lifted cheeks, and a celebratory raised fist near one shoulder, with an upright, energetic posture.",
    },
};
const mainProfilePhotoSlot = "profile-1";
function trainerPhotoPrompt(pose) {
    const { purpose, direction } = trainerPoses[pose];
    return [
        "Create one photorealistic portrait of the same adult coach in the supplied reference photo. Preserve their facial features, skin tone, hairstyle, and apparent age.",
        purpose,
        direction,
        "Show the coach facing the camera in simple coaching clothes. Use an eye-level, waist-up composition in a 3:2 landscape frame, with room around the head and gesture. Use soft, even lighting and a neutral background. Include no text, logos, or other people.",
    ].join(" ");
}

module.exports = { trainerPoses, trainerPhotoPrompt };
