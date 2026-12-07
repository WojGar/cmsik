// Start serwera HTTP
import { app } from "./app.js";
import { db, DB_PATH } from "./db.js";

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  const users = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  console.log(`\n  CMSik server → http://localhost:${PORT}`);
  console.log(`  DB: ${DB_PATH}`);
  console.log(`  Users in DB: ${users}`);
  if (users === 0) console.log("  Run `npm run seed` first to create user accounts.");
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(`\n  Port ${PORT} jest zajęty — zatrzymaj poprzednią instancję albo uruchom z PORT=3001.\n`);
    process.exit(1);
  }
  throw err;
});

function shutdown() {
  server.close();
  db.close();
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
