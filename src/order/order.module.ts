import { VerificationController } from "./verification.controller";
import { AutoReceiptService } from "./auto-receipt.service";
import { Module } from "@nestjs/common";

import { PrismaModule } from "@src/prisma/prisma.module";

import { PaymentModule } from "@src/payment/payment.module";

import { OrderController } from "./order.controller";

import { OrderAdminController } from "./order.admin.controller";

import { OrderService } from "./order.service";

@Module({
    imports: [PrismaModule, PaymentModule],

    controllers: [OrderController, OrderAdminController, VerificationController],

    providers: [AutoReceiptService, OrderService],

    exports: [OrderService],
})
export class OrderModule {}
