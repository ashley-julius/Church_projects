// ChurchPulse — task routes
// GET   /api/tasks       — Shepherd Dashboard's core query
// PATCH /api/tasks/:id   — one-tap "mark complete" with notes

const express = require("express");
const { z } = require("zod");
const { pool } = require("../config/db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

// GET /api/tasks?status=pending
// Shepherds automatically see only their own assigned tasks.
// Admins can optionally pass ?assigned_to=<user_id> to view anyone's.
router.get("/", requireAuth, requireRole("admin", "shepherd"), async (req, res) => {
  const { status, assigned_to } = req.query;

  const conditions = [];
  const params = [];

  if (req.user.role === "shepherd") {
    params.push(req.user.id);
    conditions.push(`assigned_to = $${params.length}`);
  } else if (assigned_to) {
    params.push(assigned_to);
    conditions.push(`assigned_to = $${params.length}`);
  }

  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

  try {
    const result = await pool.query(
      `SELECT t.id, t.visitor_id, t.assigned_to, t.type, t.due_date, t.status, t.notes,
              v.full_name AS visitor_name, v.phone AS visitor_phone
       FROM tasks t
       JOIN visitors v ON v.id = t.visitor_id
       ${whereClause}
       ORDER BY t.due_date ASC`,
      params
    );
    res.json({ tasks: result.rows });
  } catch (err) {
    console.error("List tasks error:", err);
    res.status(500).json({ error: "Failed to fetch tasks" });
  }
});

const updateTaskSchema = z.object({
  status: z.enum(["pending", "completed", "skipped", "overdue"]).optional(),
  notes: z.string().max(2000).optional(),
});

// PATCH /api/tasks/:id — mark complete/skipped, add notes
router.patch("/:id", requireAuth, requireRole("admin", "shepherd"), async (req, res) => {
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  if (Object.keys(parsed.data).length === 0) {
    return res.status(400).json({ error: "Provide at least one of: status, notes" });
  }

  try {
    // Shepherds can only update tasks assigned to them; admins can update any.
    // Params are always in the same fixed order — $1 status, $2 id, $3 notes,
    // $4 shepherd id (only bound when the ownership check is active) — so the
    // query text never has to shift based on role.
    const isShepherd = req.user.role === "shepherd";
    const ownershipCheck = isShepherd ? "AND assigned_to = $4" : "";
    const params = [
      parsed.data.status ?? null,
      req.params.id,
      parsed.data.notes ?? null,
    ];
    if (isShepherd) params.push(req.user.id);

    const result = await pool.query(
      `UPDATE tasks
       SET status = COALESCE($1, status),
           notes = COALESCE($3, notes)
       WHERE id = $2 ${ownershipCheck}
       RETURNING id, visitor_id, assigned_to, type, due_date, status, notes`,
      params
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Task not found or not assigned to you" });
    }

    res.json({ task: result.rows[0] });
  } catch (err) {
    console.error("Update task error:", err);
    res.status(500).json({ error: "Failed to update task" });
  }
});

module.exports = router;
