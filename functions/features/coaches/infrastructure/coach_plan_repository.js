const { removeTree } = require("../../../utils/firebase/crud.js");

module.exports = { removeCoachLibrary: uid => removeTree(`coachLibraries/${uid}`) };
