const { listDocuments, readDocument, removeTree, transact } = require("../../../utils/firebase/crud.js");

async function unlinkMember(uid, coachId) {
  await transact(async tx => {
    const path = `coachLinks/${uid}`;
    const link = await tx.read(path);
    if (!link || (coachId && link.trainerId !== coachId)) return;
    tx.set(`${path}/history/${link.id}`, { ...link, endedAt: Date.now() });
    tx.delete(path);
  });
}

async function removeCoachLinks(uid) {
  const [linked, coach] = await Promise.all([
    listDocuments("coachLinks", "trainerId", uid),
    readDocument(`coachProfiles/${uid}`),
  ]);
  await Promise.all(linked.map(record => unlinkMember(record.studentId, uid)));
  const jobs = [
    removeTree(`coachInviteLookups/${uid}`),
    removeTree(`coachLinks/${uid}`),
    removeTree(`coachPreviews/${uid}`),
    removeTree(`coachProfiles/${uid}`),
  ];
  if (coach?.inviteCode) jobs.push(removeTree(`coachInvites/${coach.inviteCode}`));
  await Promise.all(jobs);
}

const readCoachIdentity = uid => readDocument(`coachProfiles/${uid}`);
const readMessageLink = (tx, uid) => tx.read(`coachLinks/${uid}`);
async function listMessageStudents(coachId) {
  return (await listDocuments("coachLinks", "trainerId", coachId))
    .filter(link => link.endedAt == null)
    .map(link => link.studentId);
}

module.exports = { removeCoachLinks, readMessageLink, readCoachIdentity, listMessageStudents };
