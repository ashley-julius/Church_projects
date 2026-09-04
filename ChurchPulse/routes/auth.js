// ChurchPulse — auth routes
// POST /api/auth/login  { phone, password } -> { token, user }

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { pool } = require("../config/db");
const { normalizePhone } = require("../utils/phone");
const router = express.Router();

const loginSchema = z.object({
  phone: z.string().min(6),
  password: z.string().min(1),
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid input", details: parsed.error.flatten() });
  }
  const { phone, password } = parsed.data;
  const normalizedPhone = normalizePhone(phone);

  try {
    const result = await pool.query(
  `SELECT id, name, phone, role, password_hash, is_active
   FROM users
   WHERE regexp_replace(phone, '[^0-9+]', '', 'g') = $1`,
  [normalizedPhone]
);

    // Same error for "no such user" and "wrong password" — don't leak
    // which one it was, standard practice against user enumeration.
    const invalidCreds = () => res.status(401).json({ error: "Invalid phone or password" });

    if (result.rows.length === 0) return invalidCreds();

    const user = result.rows[0];
    if (!user.is_active) {
      return res.status(403).json({ error: "Account is deactivated" });
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);
    if (!passwordMatches) return invalidCreds();

    const token = jwt.sign(
      { sub: user.id, phone: user.phone, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "12h" }
    );

    res.json({
      token,
      user: { id: user.id, name: user.name, phone: user.phone, role: user.role },
    });
  } catch (err) {
    console.error("Login error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
