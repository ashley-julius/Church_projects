# ChurchPulse Production Readiness

## Completed in this update
- Responsive landing page polish
- Responsive Shepherd Dashboard polish
- Touch-friendly Visitor Journey controls
- Production environment template
- Basic security-header middleware module
- Pre-deployment file/environment checker
- Local route smoke-test script

## Before public deployment
1. Create `.env.production` from `.env.production.example`.
2. Generate a strong random `JWT_SECRET`.
3. Use a production PostgreSQL password that is not reused anywhere else.
4. Do not commit `.env`, `.env.local`, or `.env.production`.
5. Make sure HTTPS is enabled on the deployed domain.
6. Add `middleware/security-headers.js` to `server.js`:
   ```js
   const securityHeaders = require("./middleware/security-headers");
   app.use(securityHeaders);
   ```
7. Run:
   ```bash
   node scripts/predeploy-check.js
   ```
8. Start ChurchPulse and run:
   ```bash
   node scripts/smoke-test.js
   ```
9. Test login for Admin, Shepherd, and Usher.
10. Test a complete visitor flow:
    - Usher logs visitor
    - Admin assigns shepherd
    - Shepherd opens journey
    - Shepherd completes follow-up
    - Analytics updates
11. Create a final ZIP backup before deployment.

## Important
This update does not automatically rewrite `server.js`, because the current project
server file was not included in the update package. The supplied security middleware
is ready to add safely without introducing another npm dependency.
