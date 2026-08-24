// ChurchPulse — shared Postgres connection pool.
// Every route imports { pool } from here rather than creating its own
// connection — keeps connection count sane under WSL/low-resource deploys.

const { Pool } = require("pg");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

pool.on("error", (err) => {
  // Idle client errors shouldn't crash the whole server
  console.error("Unexpected error on idle Postgres client", err);
});

module.exports = { pool };
