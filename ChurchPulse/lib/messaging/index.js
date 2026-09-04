// ChurchPulse — messaging orchestrator
// Implements the graceful-degradation principle from the architecture:
// try WhatsApp first, fall back to SMS, and if both fail, log the
// attempt as "queued" so the worker retries it on its next pass rather
// than losing the follow-up entirely.

const { pool } = require("../../config/db");
const { sendConsole } = require("./console");
const { sendWhatsApp } = require("./whatsapp");
const { sendSMS } = require("./sms");
const { renderTemplate, getWhatsAppTemplate } = require("./templates");

const MODE = process.env.MESSAGING_MODE || "console"; // "console" | "live"

/**
 * Attempts to send a message to a visitor, trying WhatsApp then SMS,
 * and always writes an outbound row to `messages` reflecting the
 * outcome. Returns { sent: boolean, channel: string|null }.
 *
 * WhatsApp and SMS need different content: WhatsApp requires a
 * Meta-approved template (business-initiated message), SMS can use
 * plain text. Both are derived here from the same taskType/visitorName
 * so callers only pass the underlying facts, not pre-rendered text.
 */
async function sendToVisitor(visitorId, phone, taskType, visitorName) {
  const plainText = renderTemplate(taskType, visitorName); // used for SMS + DB log

  let attempts;
  if (MODE === "console") {
    attempts = [{ channel: "whatsapp", fn: () => sendConsole("whatsapp", phone, plainText) }];
  } else {
    const tpl = getWhatsAppTemplate(taskType);
    attempts = [
      { channel: "whatsapp", fn: () => sendWhatsApp(phone, tpl.name, tpl.language, [visitorName]) },
      { channel: "sms", fn: () => sendSMS(phone, plainText) },
    ];
  }

  for (const attempt of attempts) {
    const result = await attempt.fn();
    if (result.success) {
      await pool.query(
        `INSERT INTO messages (visitor_id, channel, direction, body, status, provider_message_id, sent_at)
         VALUES ($1, $2, 'outbound', $3, 'sent', $4, now())`,
        [visitorId, attempt.channel, plainText, result.providerId]
      );
      return { sent: true, channel: attempt.channel };
    }
    // Log the failed attempt too — useful for debugging delivery issues later
    console.error(`[messaging] ${attempt.channel} send failed for visitor ${visitorId}: ${result.error}`);
  }

  // Every channel failed — log as queued so the failure is visible in
  // the messages table, and the calling task stays 'pending' to retry.
  await pool.query(
    `INSERT INTO messages (visitor_id, channel, direction, body, status)
     VALUES ($1, 'whatsapp', 'outbound', $2, 'queued')`,
    [visitorId, plainText]
  );
  return { sent: false, channel: null };
}

module.exports = { sendToVisitor, MODE };
