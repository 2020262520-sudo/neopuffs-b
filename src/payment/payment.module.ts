import { Module } from "@nestjs/common";

import { PrismaModule } from "@src/prisma/prisma.module";

import { PaymentService } from "./payment.service";

import { PaymentController } from "./payment.controller";

import { PaymentAdminController } from "./payment.admin.controller";

@Module({
    imports: [PrismaModule],

    controllers: [PaymentController, PaymentAdminController],

    providers: [PaymentService],

    exports: [PaymentService],
})
export class PaymentModule {}
