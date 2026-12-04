import "dotenv/config";
import app from "./app.js";
import { connectToDb } from "./db/mongo.js";
import { startReminderScheduler } from "./services/notification.service.js";

const port = Number(process.env.PORT) || 3000;

async function start() {
  await connectToDb();

  app.listen(port, () => {
    console.log(`API running at http://localhost:${port}`);

    if (process.env.REMINDERS_ENABLED !== "false") {
      startReminderScheduler();
    }
  });
}

start().catch((error) => {
  console.error("Failed to start the API:", error);
  process.exit(1);
});
