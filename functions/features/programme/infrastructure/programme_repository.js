const { readDocument, removeTree } = require("../../../utils/firebase/crud.js");

const readProgramme = uid => readDocument(`programmes/${uid}`);

module.exports = { readProgramme, removeProgramme: uid => removeTree(`programmes/${uid}`) };
