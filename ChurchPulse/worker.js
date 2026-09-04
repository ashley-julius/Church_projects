// ChurchPulse — Messaging Gateway worker (Layer 04)
// A standalone process, separate from the API server — matches the
// original architecture's decoupled worker module. Run alongside
// server.js, not instead of it.
//
// Usage: set -a && source .env.local && set +a && node worker.js
//
// Every POLL_INTERVAL_MS, it finds due tasks of the automated message
// types (welcome_whatsapp, checkin_message, invite_followup), sends
// the message via the graceful-degradation chain, and marks the task
// completed on success. Human-action tasks (welcome_call,
// personal_visit) are never touched here — those stay pending until a
// shepherd completes them manually.

require("dotenv").config({ path: ".env.local" });

const { pool } = require("./config/db");
const { sendToVisitor } = require("./lib/messaging");

const POLL_INTERVAL_MS = parseInt(process.env.WORKER_POLL_INTERVAL_MS || "60000", 10);
const AUTO_MESSAGE_TYPES = ["welcome_whatsapp", "checkin_message", "invite_followup"];

async function processDueTasks() {
  const client = await pool.connect();
  try {
    const dueTasks = await client.query(
      `SELECT t.id, t.type, t.visitor_id, v.full_name, v.phone
       FROM tasks t
       JOIN visitors v ON v.id = t.visitor_id
       WHERE t.status = 'pending'
         AND t.type = ANY($1)
         AND t.due_date <= now()
       ORDER BY t.due_date ASC
       LIMIT 50`,
      [AUTO_MESSAGE_TYPES]
    );

    if (dueTasks.rows.length === 0) {
      console.log(`[worker] No due message tasks. (${new Date().toISOString()})`);
      return;
    }

    console.log(`[worker] Processing ${dueTasks.rows.length} due message task(s)...`);

    for (const task of dueTasks.rows) {
      const result = await sendToVisitor(task.visitor_id, task.phone, task.type, task.full_name);

      if (result.sent) {
        await client.query(
          `UPDATE tasks SET status = 'completed', notes = $1 WHERE id = $2`,
          [`Auto-sent via ${result.channel}`, task.id]
        );
        console.log(`[worker] ✓ Sent ${task.type} to ${task.full_name} via ${result.channel}`);
      } else {
        // Leave pending — will retry on the next poll cycle
        console.log(`[worker] ✗ Failed to send ${task.type} to ${task.full_name} — will retry`);
      }
    }
  } catch (err) {
    console.error("[worker] Error processing tasks:", err);
  } finally {
    client.release();
  }
}

console.log(`[worker] ChurchPulse Messaging Gateway starting — mode: ${process.env.MESSAGING_MODE || "console"}`);
console.log(`[worker] Polling every ${POLL_INTERVAL_MS / 1000}s`);

processDueTasks();
setInterval(processDueTasks, POLL_INTERVAL_MS);
