// ChurchPulse — user (staff) management routes
// All routes here are admin-only — this is exactly the surface that
// replaces manual `node -e ...` / `psql INSERT` steps from development.

const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const { pool } = require("../config/db");
const { requireAuth, requireRole } = require("../middleware/auth");

const router = express.Router();

const createUserSchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  role: z.enum(["admin", "shepherd", "usher"]),
  password: z.string().min(8).optional(), // if omitted, we generate one
});

function generateTempPassword() {
  // Short, readable, avoids ambiguous chars (0/O, 1/l) — easier to read
  // aloud or type on a phone when handing it to someone in person.
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomFillSync(new Uint8Array(10)))
    .map((b) => chars[b % chars.length])
    .join("");
}

// POST /api/users — create a new staff member
router.post("/", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  const { name, phone, role } = parsed.data;
  const plainPassword = parsed.data.password || generateTempPassword();

  try {
    const existing = await pool.query("SELECT id FROM users WHERE phone = $1", [phone]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ error: "A staff member with this phone already exists" });
    }

    const passwordHash = await bcrypt.hash(plainPassword, 12);
    const result = await pool.query(
      `INSERT INTO users (name, phone, role, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, phone, role, is_active, created_at`,
      [name, phone, role, passwordHash]
    );

    // Return the plaintext password ONCE, only in this response — it's
    // never retrievable again, matching the seed script's pattern.
    res.status(201).json({ user: result.rows[0], temporaryPassword: plainPassword });
  } catch (err) {
    console.error("Create user error:", err);
    res.status(500).json({ error: "Failed to create staff member" });
  }
});

// GET /api/users — list all staff
router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, phone, role, is_active, created_at
       FROM users ORDER BY created_at DESC`
    );
    res.json({ users: result.rows });
  } catch (err) {
    console.error("List users error:", err);
    res.status(500).json({ error: "Failed to fetch staff" });
  }
});

const updateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(["admin", "shepherd", "usher"]).optional(),
  is_active: z.boolean().optional(),
});

// PATCH /api/users/:id — edit role/name, or deactivate/reactivate
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  if (Object.keys(parsed.data).length === 0) {
    return res.status(400).json({ error: "Provide at least one of: name, role, is_active" });
  }

  // Prevent an admin from locking themselves out by deactivating their own account
  if (req.params.id === req.user.id && parsed.data.is_active === false) {
    return res.status(400).json({ error: "You can't deactivate your own account" });
  }

  try {
    const result = await pool.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING id, name, phone, role, is_active, created_at`,
      [parsed.data.name ?? null, parsed.data.role ?? null, parsed.data.is_active ?? null, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Staff member not found" });
    }
    res.json({ user: result.rows[0] });
  } catch (err) {
    console.error("Update user error:", err);
    res.status(500).json({ error: "Failed to update staff member" });
  }
});

module.exports = router;
