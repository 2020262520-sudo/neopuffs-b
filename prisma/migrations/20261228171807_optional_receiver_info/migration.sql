-- AlterTable
ALTER TABLE "Order" ALTER COLUMN "receiverName" DROP NOT NULL,
ALTER COLUMN "receiverPhone" DROP NOT NULL,
ALTER COLUMN "receiverAddress" DROP NOT NULL;
