// ChurchPulse — console messaging adapter (dry-run)
// Used when MESSAGING_MODE is unset or "console". Simulates a successful
// send: logs to the terminal and returns a fake provider ID, so the rest
// of the pipeline (messages table, task completion) can be built and
// tested before WhatsApp Business API / Africa's Talking credentials
// are approved and configured.

function generateFakeProviderId() {
  return "console-" + Math.random().toString(36).slice(2, 12);
}

async function sendConsole(channel, to, body) {
  console.log(`\n[DRY RUN — ${channel.toUpperCase()}] Would send to ${to}:`);
  console.log(`  "${body}"\n`);
  return { success: true, providerId: generateFakeProviderId(), error: null };
}

module.exports = { sendConsole };
