// ChurchPulse — message templates
// Kept separate from the sending logic so the wording can be edited
// without touching how messages actually go out.
//
// Two representations of the same content, for two different rules:
// - PLAIN TEXT (TEMPLATES below) is used for SMS (no template
//   restriction there) and for the human-readable copy stored in the
//   `messages` table regardless of channel.
// - WHATSAPP_TEMPLATES maps each task type to a Meta-APPROVED template
//   name. WhatsApp requires every business-initiated message (i.e.
//   every message here — the church messages first, the visitor
//   didn't message in) to use a pre-approved template, not free text.
//   These names must exactly match templates you've created and had
//   approved in Meta Business Manager. See README section on going
//   live for the exact template text to submit.

const CHURCH_NAME = process.env.CHURCH_NAME || "our church";

const TEMPLATES = {
  welcome_whatsapp: (visitorName) =>
    `Hi ${visitorName}! Thank you so much for visiting ${CHURCH_NAME} — it was wonderful having you. We'd love to stay connected. 🙏`,

  checkin_message: (visitorName) =>
    `Hi ${visitorName}, just checking in from ${CHURCH_NAME}! We hope you've been doing well since your visit. Let us know if there's anything we can pray with you about.`,

  invite_followup: (visitorName) =>
    `Hi ${visitorName}! We'd love to see you again this week at ${CHURCH_NAME}. Service times and details are always the same — we hope to see you there!`,
};

// Template name + language must match exactly what's approved in Meta
// Business Manager. The body text is fixed at approval time except for
// {{1}} placeholders — here, one variable: the visitor's name. The
// church name is baked into the approved template text itself (set at
// creation time), not passed as a variable, to keep template approval
// simple (one variable = faster review, fewer rejection reasons).
const WHATSAPP_TEMPLATES = {
  welcome_whatsapp: { name: "churchpulse_welcome", language: "en_US" },
  checkin_message: { name: "churchpulse_checkin", language: "en_US" },
  invite_followup: { name: "churchpulse_invite", language: "en_US" },
};

function renderTemplate(taskType, visitorName) {
  const fn = TEMPLATES[taskType];
  if (!fn) throw new Error(`No message template for task type: ${taskType}`);
  return fn(visitorName);
}

function getWhatsAppTemplate(taskType) {
  const tpl = WHATSAPP_TEMPLATES[taskType];
  if (!tpl) throw new Error(`No WhatsApp template mapping for task type: ${taskType}`);
  return tpl;
}

module.exports = { renderTemplate, getWhatsAppTemplate, TEMPLATES, WHATSAPP_TEMPLATES };
