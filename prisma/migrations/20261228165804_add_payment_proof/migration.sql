-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentProofUrl" TEXT,
ADD COLUMN     "paymentSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "transactionNo" TEXT;
