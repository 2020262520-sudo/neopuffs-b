-- CreateEnum
CREATE TYPE "AfterSaleStatus" AS ENUM ('PENDING', 'PROCESSING', 'RESOLVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "afterSalePending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoCompleted" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AfterSale" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "AfterSaleStatus" NOT NULL DEFAULT 'PENDING',
    "reply" TEXT,
    "handledBy" TEXT,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AfterSale_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AfterSale_orderId_createdAt_idx" ON "AfterSale"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "AfterSale_status_createdAt_idx" ON "AfterSale"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_status_shippedAt_idx" ON "Order"("status", "shippedAt");

-- AddForeignKey
ALTER TABLE "AfterSale" ADD CONSTRAINT "AfterSale_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
