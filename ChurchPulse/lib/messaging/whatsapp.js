// ChurchPulse — WhatsApp adapter (Meta Cloud API)
// Requires WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID env vars, set up
// via a Meta Business account with WhatsApp Business API enabled.
// Docs: https://developers.facebook.com/docs/whatsapp/cloud-api
//
// IMPORTANT: every message ChurchPulse sends is business-initiated (the
// church messages first) — WhatsApp requires these to use a
// pre-approved template, not free-form text. This sends type:"template",
// not type:"text". See README for exact template text to get approved
// in Meta Business Manager before this will work.

async function sendWhatsApp(to, templateName, languageCode, bodyParams = []) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;

  if (!token || !phoneNumberId) {
    return { success: false, providerId: null, error: "WhatsApp credentials not configured" };
  }

  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: languageCode },
          components: bodyParams.length
            ? [{ type: "body", parameters: bodyParams.map((p) => ({ type: "text", text: p })) }]
            : [],
        },
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      // Common failure here: template not yet approved, or name/language
      // mismatch with what's registered in Meta Business Manager.
      return { success: false, providerId: null, error: data.error?.message || "WhatsApp send failed" };
    }

    const providerId = data.messages?.[0]?.id || null;
    return { success: true, providerId, error: null };
  } catch (err) {
    return { success: false, providerId: null, error: err.message };
  }
}

module.exports = { sendWhatsApp };
