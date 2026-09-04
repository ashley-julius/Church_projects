const express = require("express");
const { pool } = require("../config/db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

router.get(
  "/overview",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const [
        visitorStats,
        taskStats,
        sourceStats,
        shepherdStats,
        visitorTrend,
        followupTrend,
        conversionStats,
      ] = await Promise.all([
        pool.query(`
          SELECT
            COUNT(*)::int AS total_visitors,
            COUNT(*) FILTER (
              WHERE visit_date >= CURRENT_DATE - INTERVAL '7 days'
            )::int AS visitors_last_7_days,
            COUNT(*) FILTER (
              WHERE visit_date >= CURRENT_DATE - INTERVAL '7 days'
            )::int AS visitors_this_week,
            COUNT(*) FILTER (
              WHERE visit_date >= CURRENT_DATE - INTERVAL '14 days'
                AND visit_date < CURRENT_DATE - INTERVAL '7 days'
            )::int AS visitors_previous_7_days,
            COUNT(*) FILTER (
              WHERE visit_date >= date_trunc('month', CURRENT_DATE)
            )::int AS visitors_this_month,
            COUNT(*) FILTER (
              WHERE source = 'returning'
            )::int AS returning_visitors,
            COUNT(*) FILTER (
              WHERE shepherd_id IS NULL
            )::int AS unassigned_visitors
          FROM visitors
        `),

        pool.query(`
          SELECT
            COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_tasks,
            COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_tasks,
            COUNT(*) FILTER (WHERE status = 'skipped')::int AS skipped_tasks,
            COUNT(*) FILTER (
              WHERE status = 'pending'
                AND due_date < CURRENT_DATE
            )::int AS overdue_tasks
          FROM tasks
        `),

        pool.query(`
          SELECT
            COALESCE(source, 'unknown') AS source,
            COUNT(*)::int AS total
          FROM visitors
          GROUP BY source
          ORDER BY total DESC
        `),

        pool.query(`
          SELECT
            u.id,
            u.name,
            COUNT(t.id)::int AS total_tasks,
            COUNT(t.id) FILTER (
              WHERE t.status = 'completed'
            )::int AS completed_tasks,
            COUNT(t.id) FILTER (
              WHERE t.status = 'pending'
                AND t.due_date < CURRENT_DATE
            )::int AS overdue_tasks,
            CASE
              WHEN COUNT(t.id) = 0 THEN 0
              ELSE ROUND(
                (
                  COUNT(t.id) FILTER (
                    WHERE t.status = 'completed'
                  )::numeric
                  / COUNT(t.id)::numeric
                ) * 100
              )::int
            END AS completion_rate
          FROM users u
          LEFT JOIN tasks t
            ON t.assigned_to = u.id
          WHERE u.role = 'shepherd'
            AND u.is_active = true
          GROUP BY u.id, u.name
          ORDER BY
            completion_rate DESC,
            completed_tasks DESC,
            u.name
        `),

        pool.query(`
          WITH days AS (
            SELECT generate_series(
              CURRENT_DATE - INTERVAL '29 days',
              CURRENT_DATE,
              INTERVAL '1 day'
            )::date AS day
          )
          SELECT
            to_char(days.day, 'YYYY-MM-DD') AS day,
            COUNT(v.id)::int AS total
          FROM days
          LEFT JOIN visitors v
            ON v.visit_date >= days.day
           AND v.visit_date < days.day + INTERVAL '1 day'
          GROUP BY days.day
          ORDER BY days.day
        `),

        pool.query(`
          WITH days AS (
            SELECT generate_series(
              CURRENT_DATE - INTERVAL '29 days',
              CURRENT_DATE,
              INTERVAL '1 day'
            )::date AS day
          )
          SELECT
            to_char(days.day, 'YYYY-MM-DD') AS day,
            COUNT(t.id)::int AS total
          FROM days
          LEFT JOIN tasks t
            ON t.status = 'completed'
           AND t.completed_at >= days.day
           AND t.completed_at < days.day + INTERVAL '1 day'
          GROUP BY days.day
          ORDER BY days.day
        `),

        pool.query(`
          WITH people AS (
            SELECT
              phone,
              COUNT(*)::int AS visit_count
            FROM visitors
            WHERE phone IS NOT NULL
              AND btrim(phone) <> ''
            GROUP BY phone
          )
          SELECT
            COUNT(*)::int AS unique_people,
            COUNT(*) FILTER (
              WHERE visit_count >= 2
            )::int AS repeat_people,
            CASE
              WHEN COUNT(*) = 0 THEN 0
              ELSE ROUND(
                (
                  COUNT(*) FILTER (
                    WHERE visit_count >= 2
                  )::numeric
                  / COUNT(*)::numeric
                ) * 100
              )::int
            END AS visitor_conversion_rate
          FROM people
        `),
      ]);

      const v = visitorStats.rows[0];
      const shepherds = shepherdStats.rows;
      const topShepherd =
        shepherds.find((s) => Number(s.completed_tasks) > 0) || null;

      res.json({
        visitors: {
          total_visitors: v.total_visitors,
          visitors_last_7_days: v.visitors_last_7_days,
          visitors_this_month: v.visitors_this_month,
          returning_visitors: v.returning_visitors,
          unassigned_visitors: v.unassigned_visitors,
        },

        tasks: taskStats.rows[0],
        sources: sourceStats.rows,
        shepherds,

        weekly: {
          this_week: v.visitors_this_week,
          last_week: v.visitors_previous_7_days,
        },

        trends: {
          visitors: visitorTrend.rows,
          followups: followupTrend.rows,
        },

        insights: {
          top_shepherd: topShepherd
            ? {
                id: topShepherd.id,
                name: topShepherd.name,
                completion_rate: topShepherd.completion_rate,
                completed_tasks: topShepherd.completed_tasks,
                total_tasks: topShepherd.total_tasks,
              }
            : null,

          unique_people:
            conversionStats.rows[0].unique_people,

          repeat_people:
            conversionStats.rows[0].repeat_people,

          visitor_conversion_rate:
            conversionStats.rows[0].visitor_conversion_rate,
        },
      });
    } catch (error) {
      console.error("Analytics overview error:", error);

      res.status(500).json({
        error: "Failed to load analytics",
      });
    }
  }
);

module.exports = router;
