// ChurchPulse — webhook routes (STUB)
// Real implementation belongs to the Messaging Gateway (Layer 04), which
// we haven't built yet. These stubs just accept the POST, log it, and
// return 200 so WhatsApp/SMS providers don't retry-storm us. No auth
// middleware here — providers call these directly, not staff users;
// signature verification will be added when the gateway is built.

const express = require("express");
const router = express.Router();

// Inbound delivery receipts / replies from WhatsApp Business API
router.post("/whatsapp", (req, res) => {
  console.log("[webhook:whatsapp] received:", JSON.stringify(req.body));
  // TODO (Layer 04): verify signature, parse delivery status or inbound
  // reply, update `messages` table accordingly.
  res.sendStatus(200);
});

// Inbound delivery receipts from the SMS provider (fallback channel)
router.post("/sms", (req, res) => {
  console.log("[webhook:sms] received:", JSON.stringify(req.body));
  // TODO (Layer 04): same as above, SMS provider's payload shape.
  res.sendStatus(200);
});

module.exports = router;
