/*
  Warnings:

  - A unique constraint covering the columns `[pickup_code]` on the table `orders` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "FulfillmentType" AS ENUM ('DELIVERY', 'PICKUP');

-- CreateEnum
CREATE TYPE "Currency" AS ENUM ('USD', 'HTG');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "PaymentProvider" ADD VALUE 'MONCASH';
ALTER TYPE "PaymentProvider" ADD VALUE 'NATCASH';
ALTER TYPE "PaymentProvider" ADD VALUE 'HAITI_CARD';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "fulfillment_type" "FulfillmentType" NOT NULL DEFAULT 'DELIVERY',
ADD COLUMN     "is_gift_for_other" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "picked_up_at" TIMESTAMP(3),
ADD COLUMN     "pickup_code" TEXT,
ADD COLUMN     "recipient_name" TEXT,
ADD COLUMN     "recipient_note" TEXT,
ADD COLUMN     "recipient_phone" TEXT;

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "charged_amount_cents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "currency" "Currency" NOT NULL DEFAULT 'USD',
ADD COLUMN     "exchange_rate" DOUBLE PRECISION NOT NULL DEFAULT 1,
ADD COLUMN     "payer_phone" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "orders_pickup_code_key" ON "orders"("pickup_code");
