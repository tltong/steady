const { removeTree } = require("../../../utils/firebase/crud.js");

module.exports = { removeCoachMessages: uid => removeTree(`coachMessages/${uid}`) };
