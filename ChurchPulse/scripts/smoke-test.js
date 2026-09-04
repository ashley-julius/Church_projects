const http = require("http");

const base = process.env.CHURCHPULSE_TEST_URL || "http://localhost:4000";
const routes = [
  "/",
  "/health",
  "/admin-console.html",
  "/shepherd-dashboard.html",
  "/usher-mode.html"
];

function get(pathname) {
  return new Promise((resolve) => {
    const url = new URL(pathname, base);

    const req = http.get(url, (res) => {
      res.resume();
      resolve({
        route: pathname,
        status: res.statusCode
      });
    });

    req.on("error", (error) => {
      resolve({
        route: pathname,
        error: error.message
      });
    });
  });
}

(async () => {
  console.log(`\nTesting ChurchPulse at ${base}\n`);
  let failed = false;

  for (const route of routes) {
    const result = await get(route);

    if (result.error) {
      failed = true;
      console.error(`✗ ${route} -> ${result.error}`);
      continue;
    }

    if (result.status >= 200 && result.status < 400) {
      console.log(`✓ ${route} -> ${result.status}`);
    } else {
      failed = true;
      console.error(`✗ ${route} -> ${result.status}`);
    }
  }

  process.exit(failed ? 1 : 0);
})();
