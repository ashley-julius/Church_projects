const fs = require("fs");
const path = require("path");

const root = process.cwd();

const requiredFiles = [
  "server.js",
  "package.json",
  "public/index.html",
  "public/admin-console.html",
  "public/shepherd-dashboard.html",
  "public/usher-mode.html"
];

let failed = false;

function ok(msg) {
  console.log("✓", msg);
}

function bad(msg) {
  failed = true;
  console.error("✗", msg);
}

console.log("\nChurchPulse pre-deployment check\n");

for (const file of requiredFiles) {
  const full = path.join(root, file);
  fs.existsSync(full) ? ok(`${file} exists`) : bad(`${file} is missing`);
}

const envCandidates = [".env.production", ".env.local", ".env"];
const envFile = envCandidates.find(f => fs.existsSync(path.join(root, f)));

if (!envFile) {
  bad("No environment file found");
} else {
  ok(`${envFile} found`);

  const envText = fs.readFileSync(path.join(root, envFile), "utf8");

  if (!/DATABASE_URL\s*=/.test(envText)) bad("DATABASE_URL is missing");
  else ok("DATABASE_URL is present");

  if (!/JWT_SECRET\s*=/.test(envText)) bad("JWT_SECRET is missing");
  else ok("JWT_SECRET is present");

  if (/CHANGE_ME|your-domain\.example/i.test(envText)) {
    bad(`${envFile} still contains placeholder values`);
  }
}

const pkgPath = path.join(root, "package.json");
if (fs.existsSync(pkgPath)) {
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    if (pkg.scripts && pkg.scripts.start) ok("npm start script exists");
    else bad("package.json has no start script");

    if (pkg.scripts && pkg.scripts.dev) ok("npm run dev script exists");
  } catch {
    bad("package.json could not be parsed");
  }
}

console.log("");
if (failed) {
  console.error("Pre-deployment check FAILED. Fix the items above before deploying.");
  process.exit(1);
}

console.log("Pre-deployment check PASSED.");
