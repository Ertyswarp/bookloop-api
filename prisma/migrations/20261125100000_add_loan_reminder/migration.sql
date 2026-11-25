-- AlterTable
ALTER TABLE "loans" ADD COLUMN "reminder_sent_at" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "loans_due_date_idx" ON "loans"("due_date");
