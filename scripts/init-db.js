const { execSync } = require("child_process");

/**
 * Initializes or syncs the PostgreSQL database strictly from prisma/schema.prisma.
 * (Replaced legacy raw-SQL DDL script that used outdated column names.)
 */
function init() {
  console.log("Syncing database schema from prisma/schema.prisma...");
  execSync("npx prisma db push", { stdio: "inherit" });
  console.log("Database schema synced successfully.");
}

try {
  init();
} catch (err) {
  console.error("Database initialization failed:", err.message);
  process.exit(1);
}
