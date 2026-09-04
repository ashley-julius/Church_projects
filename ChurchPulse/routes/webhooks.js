// ChurchPulse — webhook routes (Messaging Gateway, Layer 04)
// Handles delivery-status updates and inbound replies from both
// providers. No staff auth here — these are called directly by
// WhatsApp/Africa's Talking, not by a logged-in user.
//
// Always respond 200 on POST, even when something inside fails —
// providers retry-storm a webhook that doesn't acknowledge receipt,
// which would just multiply the problem. Errors are logged instead.

const express = require("express");
const { pool } = require("../config/db");

const router = express.Router();

// Most-recent visitor row matching a phone number. A phone can appear
// on multiple visits — the most recent one is the reasonable match for
// an inbound reply arriving "now."
async function findVisitorIdByPhone(phone) {
  const result = await pool.query(
    `SELECT id FROM visitors WHERE phone = $1 ORDER BY visit_date DESC LIMIT 1`,
    [phone]
  );
  return result.rows[0]?.id || null;
}

// ===================== WhatsApp (Meta Cloud API) =====================

// Meta calls this once, with a GET, when you register the webhook URL
// in the App Dashboard — it's a handshake, not a real event.
router.get("/whatsapp", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

router.post("/whatsapp", async (req, res) => {
  res.sendStatus(200); // acknowledge immediately, process after

  try {
    const entries = req.body.entry || [];
    for (const entry of entries) {
      for (const change of entry.changes || []) {
        const value = change.value || {};

        // Delivery/read status updates for messages we sent
        for (const status of value.statuses || []) {
          // Meta's status strings (sent/delivered/read/failed) match
          // our message_status enum values directly.
          await pool.query(
            `UPDATE messages SET status = $1 WHERE provider_message_id = $2`,
            [status.status, status.id]
          );
        }

        // Inbound replies from guests
        for (const msg of value.messages || []) {
          const phone = msg.from;
          const body = msg.text?.body || `[${msg.type} message]`;
          const visitorId = await findVisitorIdByPhone(phone);

          if (!visitorId) {
            console.log(`[webhook:whatsapp] Inbound message from unknown number ${phone}, skipping`);
            continue;
          }

          await pool.query(
            `INSERT INTO messages (visitor_id, channel, direction, body, status, provider_message_id, sent_at)
             VALUES ($1, 'whatsapp', 'inbound', $2, 'delivered', $3, now())`,
            [visitorId, body, msg.id]
          );
        }
      }
    }
  } catch (err) {
    console.error("[webhook:whatsapp] Error processing payload:", err);
  }
});

// ===================== SMS (Africa's Talking) =====================
// AT posts delivery reports and inbound SMS as form-encoded data, not
// JSON — handled by the urlencoded parser mounted in server.js.

function mapAfricasTalkingStatus(atStatus) {
  const s = (atStatus || "").toLowerCase();
  if (s.includes("success")) return "delivered";
  if (s.includes("sent") || s.includes("submit")) return "sent";
  return "failed";
}

router.post("/sms", async (req, res) => {
  res.sendStatus(200);

  try {
    const body = req.body;

    // Delivery report shape: { id, status, phoneNumber, ... }
    if (body.id && body.status) {
      await pool.query(
        `UPDATE messages SET status = $1 WHERE provider_message_id = $2`,
        [mapAfricasTalkingStatus(body.status), body.id]
      );
      return;
    }

    // Inbound SMS shape: { from, to, text, id, ... }
    if (body.from && body.text) {
      const visitorId = await findVisitorIdByPhone(body.from);
      if (!visitorId) {
        console.log(`[webhook:sms] Inbound SMS from unknown number ${body.from}, skipping`);
        return;
      }
      await pool.query(
        `INSERT INTO messages (visitor_id, channel, direction, body, status, provider_message_id, sent_at)
         VALUES ($1, 'sms', 'inbound', $2, 'delivered', $3, now())`,
        [visitorId, body.text, body.id || null]
      );
    }
  } catch (err) {
    console.error("[webhook:sms] Error processing payload:", err);
  }
});

module.exports = router;
