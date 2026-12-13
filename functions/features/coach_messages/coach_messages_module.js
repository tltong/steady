const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { removeCoachMessages } = require("./infrastructure/messages_repository.js");
const { deliverDirectMessage } = require("./application/deliver_direct_message.js");

const sendSteadyCoachMessage = onDocumentCreated({
  document: "coachOutboxes/{coachId}/directMessages/{id}",
  timeoutSeconds: 180, maxInstances: 5, retry: true,
}, event => deliverDirectMessage(event.params.coachId, event.params.id, event.data?.data()));

module.exports = { removeCoachMessages, sendSteadyCoachMessage };
