-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "dispatchSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "dispatchSubmittedBy" TEXT,
ADD COLUMN     "dispatchWarehouse" TEXT;
