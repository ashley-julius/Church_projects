// ChurchPulse — visitor routes
// POST /api/visitors  — Usher Mode entry point. Inserts the visitor AND
//                        generates the 7-day follow-up chain, atomically.
// GET  /api/visitors  — recent visitors list (admin/shepherd)

const express = require("express");
const { z } = require("zod");
const { pool } = require("../config/db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { buildFollowUpChain } = require("../utils/taskChain");

const router = express.Router();

const createVisitorSchema = z.object({
  full_name: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  source: z.string().max(50).optional(),
  shepherd_id: z.string().uuid().optional().nullable(),
});

// POST /api/visitors — usher and admin can log a visitor
router.post("/", requireAuth, requireRole("usher", "admin"), async (req, res) => {
  const parsed = createVisitorSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  const { full_name, phone, source, shepherd_id } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const visitorResult = await client.query(
      `INSERT INTO visitors (full_name, phone, source, shepherd_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, full_name, phone, visit_date, source, shepherd_id, created_at`,
      [full_name, phone, source ?? null, shepherd_id ?? null]
    );
    const visitor = visitorResult.rows[0];

    // Generate and bulk-insert the 7-day follow-up chain
    const chain = buildFollowUpChain(visitor.id, visitor.shepherd_id, visitor.visit_date);

    const insertedTasks = [];
    for (const task of chain) {
      const taskResult = await client.query(
        `INSERT INTO tasks (visitor_id, assigned_to, type, due_date, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, type, due_date, status, assigned_to`,
        [task.visitor_id, task.assigned_to, task.type, task.due_date, task.status]
      );
      insertedTasks.push(taskResult.rows[0]);
    }

    await client.query("COMMIT");

    res.status(201).json({ visitor, tasks: insertedTasks });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Create visitor error:", err);
    res.status(500).json({ error: "Failed to create visitor" });
  } finally {
    client.release();
  }
});

// GET /api/visitors — admin and shepherds can view the list
router.get("/", requireAuth, requireRole("admin", "shepherd"), async (req, res) => {
  try {
    // Shepherds only see visitors assigned to them; admins see everyone
    const isAdmin = req.user.role === "admin";
    const query = isAdmin
      ? `SELECT id, full_name, phone, visit_date, source, shepherd_id, created_at
         FROM visitors ORDER BY visit_date DESC LIMIT 50`
      : `SELECT id, full_name, phone, visit_date, source, shepherd_id, created_at
         FROM visitors WHERE shepherd_id = $1 ORDER BY visit_date DESC LIMIT 50`;
    const params = isAdmin ? [] : [req.user.id];

    const result = await pool.query(query, params);
    res.json({ visitors: result.rows });
  } catch (err) {
    console.error("List visitors error:", err);
    res.status(500).json({ error: "Failed to fetch visitors" });
  }
});

const assignShepherdSchema = z.object({
  shepherd_id: z.string().uuid().nullable(),
});

// PATCH /api/visitors/:id — admin assigns (or reassigns) a shepherd.
// Also updates any still-pending tasks for this visitor so the new
// shepherd actually sees them — reassigning only the visitor row would
// silently leave the old tasks orphaned to nobody or the old shepherd.
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = assignShepherdSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  const { shepherd_id } = parsed.data;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const visitorResult = await client.query(
      `UPDATE visitors SET shepherd_id = $1 WHERE id = $2
       RETURNING id, full_name, phone, visit_date, source, shepherd_id, created_at`,
      [shepherd_id, req.params.id]
    );
    if (visitorResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "Visitor not found" });
    }

    // Only touch tasks that haven't been actioned yet
    await client.query(
      `UPDATE tasks SET assigned_to = $1 WHERE visitor_id = $2 AND status = 'pending'`,
      [shepherd_id, req.params.id]
    );

    await client.query("COMMIT");
    res.json({ visitor: visitorResult.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("Assign shepherd error:", err);
    res.status(500).json({ error: "Failed to assign shepherd" });
  } finally {
    client.release();
  }
});

module.exports = router;
