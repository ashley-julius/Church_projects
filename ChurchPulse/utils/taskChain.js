// ChurchPulse — 7-day follow-up task chain
// Called once, right after a visitor row is inserted. Returns an array of
// task rows ready to bulk-insert. Kept as a pure function (no DB access)
// so the cadence/types can be unit-tested and tweaked without touching
// the route or the schema.

const CHAIN = [
  { offsetDays: 0, type: "welcome_whatsapp" }, // same day — instant onboarding message
  { offsetDays: 1, type: "welcome_call" },      // next day — personal phone call
  { offsetDays: 3, type: "checkin_message" },   // mid-week check-in
  { offsetDays: 5, type: "personal_visit" },    // home/in-person visit
  { offsetDays: 7, type: "invite_followup" },   // invite to next service/event
];

/**
 * @param {string} visitorId
 * @param {string|null} assignedTo - shepherd_id from the visitor row, or null
 * @param {Date} [fromDate] - defaults to now
 * @returns {Array<{visitor_id: string, assigned_to: string|null, type: string, due_date: Date, status: string}>}
 */
function buildFollowUpChain(visitorId, assignedTo, fromDate = new Date()) {
  return CHAIN.map(({ offsetDays, type }) => {
    const dueDate = new Date(fromDate);
    dueDate.setDate(dueDate.getDate() + offsetDays);
    return {
      visitor_id: visitorId,
      assigned_to: assignedTo,
      type,
      due_date: dueDate,
      status: "pending",
    };
  });
}

module.exports = { buildFollowUpChain, CHAIN };
