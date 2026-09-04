// ChurchPulse — user (staff) management routes

const express = require("express");
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const { z } = require("zod");
const { pool } = require("../config/db");
const { requireAuth, requireRole } = require("../middleware/auth");
const { normalizePhone } = require("../utils/phone");

const router = express.Router();

const createUserSchema = z.object({
  name: z.string().min(1).max(100),
  phone: z.string().min(6).max(20),
  role: z.enum(["admin", "shepherd", "usher"]),
  password: z.string().min(8).optional(),
});

function generateTempPassword() {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.randomFillSync(new Uint8Array(10)))
    .map((b) => chars[b % chars.length])
    .join("");
}

router.post("/", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = createUserSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid input",
      details: parsed.error.flatten(),
    });
  }

  const { name, phone, role } = parsed.data;
  const normalizedPhone = normalizePhone(phone);

  if (normalizedPhone.length < 6) {
    return res.status(400).json({ error: "Invalid phone number" });
  }

  const plainPassword = parsed.data.password || generateTempPassword();

  try {
    const existing = await pool.query(
      `SELECT id
       FROM users
       WHERE regexp_replace(phone, '[^0-9+]', '', 'g') = $1`,
      [normalizedPhone]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        error: "A staff member with this phone already exists",
      });
    }

    const passwordHash = await bcrypt.hash(plainPassword, 12);
    const mustChangePassword = role !== "admin";

    const result = await pool.query(
      `INSERT INTO users (
         name, phone, role, password_hash, must_change_password
       )
       VALUES ($1, $2, $3, $4, $5)
       RETURNING
         id, name, phone, role, is_active,
         must_change_password, created_at`,
      [
        name,
        normalizedPhone,
        role,
        passwordHash,
        mustChangePassword,
      ]
    );

    res.status(201).json({
      user: result.rows[0],
      temporaryPassword: plainPassword,
    });
  } catch (err) {
    console.error("Create user error:", err);
    res.status(500).json({ error: "Failed to create staff member" });
  }
});

router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         id, name, phone, role, is_active,
         must_change_password, created_at
       FROM users
       ORDER BY created_at DESC`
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

router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const parsed = updateUserSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid input",
      details: parsed.error.flatten(),
    });
  }

  if (Object.keys(parsed.data).length === 0) {
    return res.status(400).json({
      error: "Provide at least one of: name, role, is_active",
    });
  }

  if (req.params.id === req.user.id && parsed.data.is_active === false) {
    return res.status(400).json({
      error: "You can't deactivate your own account",
    });
  }

  try {
    const result = await pool.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           role = COALESCE($2, role),
           is_active = COALESCE($3, is_active)
       WHERE id = $4
       RETURNING
         id, name, phone, role, is_active,
         must_change_password, created_at`,
      [
        parsed.data.name ?? null,
        parsed.data.role ?? null,
        parsed.data.is_active ?? null,
        req.params.id,
      ]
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

router.post(
  "/:id/reset-password",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const target = await pool.query(
        `SELECT id, name, phone, role, is_active
         FROM users
         WHERE id = $1`,
        [req.params.id]
      );

      if (target.rows.length === 0) {
        return res.status(404).json({ error: "Staff member not found" });
      }

      if (target.rows[0].role === "admin") {
        return res.status(400).json({
          error: "Admin passwords cannot be reset from the staff reset tool",
        });
      }

      const plainPassword = generateTempPassword();
      const passwordHash = await bcrypt.hash(plainPassword, 12);

      const result = await pool.query(
        `UPDATE users
         SET password_hash = $1,
             must_change_password = TRUE,
             updated_at = NOW()
         WHERE id = $2
         RETURNING
           id, name, phone, role, is_active, must_change_password`,
        [passwordHash, req.params.id]
      );

      res.json({
        user: result.rows[0],
        temporaryPassword: plainPassword,
        message:
          "Temporary password generated. The staff member must change it after signing in.",
      });
    } catch (err) {
      console.error("Reset password error:", err);
      res.status(500).json({ error: "Failed to reset staff password" });
    }
  }
);

module.exports = router;
