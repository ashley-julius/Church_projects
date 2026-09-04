// ChurchPulse — SMS adapter (Twilio)
// Fallback channel when WhatsApp fails or isn't configured.
//
// NOTE: Africa's Talking (the original choice for this adapter) does
// NOT support Sierra Leone — its documented country coverage is Kenya,
// Uganda, Tanzania, Rwanda, Nigeria, Ghana, and a few others, but not
// Sierra Leone. Twilio has verified Sierra Leone coverage and is used
// here instead. Requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and
// TWILIO_FROM_NUMBER env vars from a Twilio account.
// Docs: https://www.twilio.com/docs/sms/send-messages

async function sendSMS(to, body) {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;

  if (!accountSid || !authToken || !fromNumber) {
    return { success: false, providerId: null, error: "SMS credentials not configured" };
  }

  try {
    const params = new URLSearchParams({ To: to, From: fromNumber, Body: body });
    const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: params.toString(),
      }
    );

    const data = await res.json();

    if (!res.ok) {
      return { success: false, providerId: null, error: data.message || "SMS send failed" };
    }

    // Twilio's initial statuses are "queued"/"accepted" — genuine
    // delivery confirmation arrives later via the status callback webhook.
    return { success: true, providerId: data.sid || null, error: null };
  } catch (err) {
    return { success: false, providerId: null, error: err.message };
  }
}

module.exports = { sendSMS };
