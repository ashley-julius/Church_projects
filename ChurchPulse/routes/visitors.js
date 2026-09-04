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


// GET /api/visitors/:id/journey — person-level visitor journey.
router.get(
  "/:id/journey",
  requireAuth,
  requireRole("admin", "shepherd"),
  async (req, res) => {
    try {
      const targetResult = await pool.query(
        `SELECT
           v.id,
           v.full_name,
           v.phone,
           v.visit_date,
           v.source,
           v.shepherd_id,
           u.name AS shepherd_name
         FROM visitors v
         LEFT JOIN users u ON u.id = v.shepherd_id
         WHERE v.id = $1`,
        [req.params.id]
      );

      if (targetResult.rows.length === 0) {
        return res.status(404).json({ error: "Visitor not found" });
      }

      const target = targetResult.rows[0];

      // Shepherds may only open journeys for people currently assigned to them.
      if (
        req.user.role === "shepherd" &&
        target.shepherd_id !== req.user.id
      ) {
        return res.status(403).json({
          error: "This visitor is not assigned to you",
        });
      }

      const [
        visitsResult,
        tasksResult,
        summaryResult,
        sourceResult,
        notesResult,
      ] = await Promise.all([
        pool.query(
          `SELECT
             v.id,
             v.full_name,
             v.phone,
             v.visit_date,
             v.source,
             v.shepherd_id,
             u.name AS shepherd_name
           FROM visitors v
           LEFT JOIN users u ON u.id = v.shepherd_id
           WHERE v.phone = $1
           ORDER BY v.visit_date ASC`,
          [target.phone]
        ),

        pool.query(
          `SELECT
             t.id,
             t.visitor_id,
             t.assigned_to,
             assignee.name AS assigned_to_name,
             t.type,
             t.due_date,
             t.status,
             t.notes,
             t.created_at,
             t.completed_at
           FROM tasks t
           JOIN visitors v ON v.id = t.visitor_id
           LEFT JOIN users assignee ON assignee.id = t.assigned_to
           WHERE v.phone = $1
           ORDER BY COALESCE(t.completed_at, t.due_date, t.created_at) ASC`,
          [target.phone]
        ),

        pool.query(
          `SELECT
             COUNT(*)::int AS total_visits,
             MIN(visit_date) AS first_visit,
             MAX(visit_date) AS latest_visit
           FROM visitors
           WHERE phone = $1`,
          [target.phone]
        ),

        pool.query(
          `SELECT source, COUNT(*)::int AS total
           FROM visitors
           WHERE phone = $1
             AND source IS NOT NULL
           GROUP BY source
           ORDER BY total DESC, source
           LIMIT 1`,
          [target.phone]
        ),

        pool.query(
          `SELECT
             vn.id,
             vn.note,
             vn.created_at,
             vn.author_id,
             u.name AS author_name
           FROM visitor_notes vn
           JOIN visitors v ON v.id = vn.visitor_id
           LEFT JOIN users u ON u.id = vn.author_id
           WHERE v.phone = $1
           ORDER BY vn.created_at DESC`,
          [target.phone]
        ),
      ]);

      const visits = visitsResult.rows;
      const tasks = tasksResult.rows;
      const baseSummary = summaryResult.rows[0];

      const latestVisit =
        visits.length > 0
          ? visits[visits.length - 1]
          : target;

      const completedTasks =
        tasks.filter((task) => task.status === "completed").length;

      const openTasks =
        tasks.filter((task) =>
          task.status === "pending" || task.status === "overdue"
        ).length;

      res.json({
        person: {
          anchor_visitor_id: target.id,
          full_name: latestVisit.full_name || target.full_name,
          phone: target.phone,
        },

        summary: {
          total_visits: Number(baseSummary.total_visits || 0),
          first_visit: baseSummary.first_visit,
          latest_visit: baseSummary.latest_visit,
          has_returned: Number(baseSummary.total_visits || 0) >= 2,
          current_shepherd_id: latestVisit.shepherd_id || null,
          current_shepherd_name: latestVisit.shepherd_name || null,
          primary_source:
            sourceResult.rows[0]?.source || latestVisit.source || null,
          total_tasks: tasks.length,
          completed_tasks: completedTasks,
          open_tasks: openTasks,
        },

        visits,
        tasks,
        notes: notesResult.rows,
      });
    } catch (err) {
      console.error("Visitor journey error:", err);
      res.status(500).json({ error: "Failed to load visitor journey" });
    }
  }
);

// POST /api/visitors/:id/notes — add a pastoral note.
router.post(
  "/:id/notes",
  requireAuth,
  requireRole("admin", "shepherd"),
  async (req, res) => {
    const note =
      typeof req.body?.note === "string"
        ? req.body.note.trim()
        : "";

    if (!note) {
      return res.status(400).json({
        error: "Pastoral note is required",
      });
    }

    if (note.length > 2000) {
      return res.status(400).json({
        error: "Pastoral note must be 2,000 characters or fewer",
      });
    }

    try {
      const visitorResult = await pool.query(
        `SELECT id, shepherd_id
         FROM visitors
         WHERE id = $1`,
        [req.params.id]
      );

      if (visitorResult.rows.length === 0) {
        return res.status(404).json({
          error: "Visitor not found",
        });
      }

      const visitor = visitorResult.rows[0];

      if (
        req.user.role === "shepherd" &&
        visitor.shepherd_id !== req.user.id
      ) {
        return res.status(403).json({
          error: "This visitor is not assigned to you",
        });
      }

      const result = await pool.query(
        `INSERT INTO visitor_notes (
           visitor_id,
           author_id,
           note
         )
         VALUES ($1, $2, $3)
         RETURNING
           id,
           visitor_id,
           author_id,
           note,
           created_at`,
        [req.params.id, req.user.id, note]
      );

      res.status(201).json({
        note: result.rows[0],
      });
    } catch (err) {
      console.error("Add pastoral note error:", err);
      res.status(500).json({
        error: "Failed to save pastoral note",
      });
    }
  }
);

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
