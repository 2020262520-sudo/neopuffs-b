-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('WECHAT', 'ALIPAY');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "paymentMethod" "PaymentMethod";

-- CreateTable
CREATE TABLE "PaymentChannel" (
    "id" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "qrcodePath" TEXT,
    "suspendReason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentChannel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentChannel_method_key" ON "PaymentChannel"("method");


-- Migrate existing payment channels

INSERT INTO "PaymentChannel" (
    "id",
    "method",
    "enabled",
    "qrcodePath",
    "suspendReason",
    "version",
    "updatedBy",
    "createdAt",
    "updatedAt"
)
SELECT
    'wechat-default',
    'WECHAT'::"PaymentMethod",
    "enabled",
    "qrcodePath",
    "suspendReason",
    "version",
    "updatedBy",
    "createdAt",
    "updatedAt"
FROM "PaymentConfig"
WHERE "id" = 'default'
ON CONFLICT ("method") DO NOTHING;

INSERT INTO "PaymentChannel" (
    "id",
    "method",
    "enabled",
    "version",
    "createdAt",
    "updatedAt"
)
VALUES
    ('wechat-default', 'WECHAT', false, 1, NOW(), NOW()),
    ('alipay-default', 'ALIPAY', false, 1, NOW(), NOW())
ON CONFLICT ("method") DO NOTHING;
