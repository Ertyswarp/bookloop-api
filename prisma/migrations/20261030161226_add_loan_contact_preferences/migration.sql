-- AlterTable
ALTER TABLE "users" ADD COLUMN     "phone_number" TEXT,
ADD COLUMN     "share_phone_with_loans" BOOLEAN NOT NULL DEFAULT false;
