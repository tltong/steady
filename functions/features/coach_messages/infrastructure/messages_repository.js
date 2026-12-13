const { removeFiles, removeTree } = require("../../../utils/firebase/crud.js");

const removeCoachMessages = uid => Promise.all([
  removeTree(`coachMessages/${uid}`), removeTree(`coachInboxes/${uid}`), removeTree(`coachOutboxes/${uid}`),
  removeFiles(`coachMessageDrafts/${uid}/`), removeTree(`coachMessageAssets/${uid}`),
]);

module.exports = { removeCoachMessages };
