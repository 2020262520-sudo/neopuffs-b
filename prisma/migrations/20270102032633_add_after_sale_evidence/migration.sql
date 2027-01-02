-- CreateTable
CREATE TABLE "AfterSaleEvidence" (
    "id" TEXT NOT NULL,
    "afterSaleId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AfterSaleEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AfterSaleEvidence_filename_key" ON "AfterSaleEvidence"("filename");

-- CreateIndex
CREATE INDEX "AfterSaleEvidence_afterSaleId_idx" ON "AfterSaleEvidence"("afterSaleId");

-- AddForeignKey
ALTER TABLE "AfterSaleEvidence" ADD CONSTRAINT "AfterSaleEvidence_afterSaleId_fkey" FOREIGN KEY ("afterSaleId") REFERENCES "AfterSale"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
