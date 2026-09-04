// ChurchPulse — API Engine entry point (Layer 02)
// WSL: set -a && source .env.local && set +a && node server.js
//   or: npm run dev   (auto-restarts on file change)

require("dotenv").config({ path: ".env.local" });

const express = require("express");
const cors = require("cors");
const securityHeaders = require("./middleware/security-headers");

const authRoutes = require("./routes/auth");
const visitorRoutes = require("./routes/visitors");
const taskRoutes = require("./routes/tasks");
const webhookRoutes = require("./routes/webhooks");
const userRoutes = require("./routes/users");
const analyticsRoutes = require("./routes/analytics");

const app = express();
app.use(securityHeaders);
app.use(cors());
app.use(express.json());
// Africa's Talking posts delivery reports and inbound SMS as
// form-encoded data, not JSON — needed for the webhook routes.
app.use(express.urlencoded({ extended: true }));

// Serve the client HTML files (Usher Mode, Shepherd Dashboard, Admin
// Console) from the same server as the API. One deployed URL for
// everything — no separate static host, no API_BASE_URL to edit per
// environment.
app.use(express.static("public"));

// Health check — useful for confirming the server + WSL setup is alive
app.get("/health", (req, res) => res.json({ status: "ok" }));

app.use("/api/auth", authRoutes);
app.use("/api/visitors", visitorRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/users", userRoutes);
app.use("/api/analytics", analyticsRoutes);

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
