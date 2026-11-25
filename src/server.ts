
import app from "./app";
import { startReminderScheduler } from "./modules/notifications/notification.service";

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
  console.log(`BookLoop API running on http://localhost:${PORT}`);

  if (process.env.REMINDERS_ENABLED !== "false") {
    startReminderScheduler();
  }
});