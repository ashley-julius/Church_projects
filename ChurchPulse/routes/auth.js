// ChurchPulse — auth routes
// POST /api/auth/login  { phone, password } -> { token, user }

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { pool } = require("../config/db");
const { normalizePhone } = require("../utils/phone");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

const loginSchema = z.object({
  phone: z.string().min(6),
  password: z.string().min(1),
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Invalid input",
      details: parsed.error.flatten(),
    });
  }

  const { phone, password } = parsed.data;
  const normalizedPhone = normalizePhone(phone);

  try {
    const result = await pool.query(
      `SELECT
         id,
         name,
         phone,
         role,
         password_hash,
         is_active,
         must_change_password
       FROM users
       WHERE regexp_replace(phone, '[^0-9+]', '', 'g') = $1`,
      [normalizedPhone]
    );

    const invalidCreds = () =>
      res.status(401).json({ error: "Invalid phone or password" });

    if (result.rows.length === 0) return invalidCreds();

    const user = result.rows[0];

    if (!user.is_active) {
      return res.status(403).json({ error: "Account is deactivated" });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) return invalidCreds();

    const token = jwt.sign(
      { sub: user.id, phone: user.phone, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );

    res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        role: user.role,
        must_change_password: Boolean(user.must_change_password),
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

const changePasswordSchema = z.object({
  newPassword: z.string().min(8).max(128),
});

router.post("/change-password", requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);

  if (!parsed.success) {
    return res.status(400).json({
      error: "Password must be between 8 and 128 characters",
    });
  }

  try {
    const current = await pool.query(
      "SELECT password_hash FROM users WHERE id = $1",
      [req.user.id]
    );

    if (current.rows.length === 0) {
      return res.status(404).json({ error: "User not found" });
    }

    const sameAsCurrent = await bcrypt.compare(
      parsed.data.newPassword,
      current.rows[0].password_hash
    );

    if (sameAsCurrent) {
      return res.status(400).json({
        error: "Choose a new password different from the temporary password",
      });
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);

    const result = await pool.query(
      `UPDATE users
       SET password_hash = $1,
           must_change_password = FALSE,
           updated_at = NOW()
       WHERE id = $2
       RETURNING id, name, phone, role, must_change_password`,
      [passwordHash, req.user.id]
    );

    res.json({
      message: "Password changed successfully",
      user: result.rows[0],
    });
  } catch (err) {
    console.error("Change password error:", err);
    res.status(500).json({ error: "Failed to change password" });
  }
});

module.exports = router;
