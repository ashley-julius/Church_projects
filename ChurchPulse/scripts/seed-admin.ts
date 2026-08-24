// ChurchPulse — seed an initial admin user
// Usage (WSL, after migrations have run):
//   set -a && source .env.local && set +a
//   npx tsx scripts/seed-admin.ts

import { Pool } from "pg";
import bcrypt from "bcryptjs";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  const name = "Ashley Admin";
  const phone = "+232000000000"; // TODO: replace with real admin phone
  const plainPassword = "Admin1234!"; // TODO: change after first login
  const role = "admin";

  const passwordHash = await bcrypt.hash(plainPassword, 12);

  const existing = await pool.query("SELECT id FROM users WHERE phone = $1", [phone]);
  if (existing.rows.length > 0) {
    console.log(`Admin with phone ${phone} already exists (id: ${existing.rows[0].id})`);
    await pool.end();
    return;
  }

  const result = await pool.query(
    `INSERT INTO users (name, phone, role, password_hash, is_active)
     VALUES ($1, $2, $3, $4, true)
     RETURNING id, name, phone, role`,
    [name, phone, role, passwordHash]
  );

  console.log("Admin user created:", result.rows[0]);
  console.log(`Login phone: ${phone}`);
  console.log(`Login password: ${plainPassword} (change this after first login)`);

  await pool.end();
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
