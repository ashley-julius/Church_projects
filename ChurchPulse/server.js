// ChurchPulse — API Engine entry point (Layer 02)
// WSL: set -a && source .env.local && set +a && node server.js
//   or: npm run dev   (auto-restarts on file change)

require("dotenv").config({ path: ".env.local" });

const express = require("express");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const visitorRoutes = require("./routes/visitors");
const taskRoutes = require("./routes/tasks");
const webhookRoutes = require("./routes/webhooks");
const userRoutes = require("./routes/users");

const app = express();
app.use(cors());
app.use(express.json());

// Health check — useful for confirming the server + WSL setup is alive
app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRoutes);
app.use("/api/visitors", visitorRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/users", userRoutes);

// Fallback 404
app.use((req, res) => res.status(404).json({ error: "Not found" }));

// Central error handler (catches anything thrown outside try/catch in routes)
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`ChurchPulse API → http://localhost:${PORT}`);
});
