import { Module } from "@nestjs/common";

import { PrismaModule } from "@src/prisma/prisma.module";

import { OrderController } from "./order.controller";

import { OrderAdminController } from "./order.admin.controller";

import { OrderService } from "./order.service";

@Module({
    imports: [PrismaModule],

    controllers: [OrderController, OrderAdminController],

    providers: [OrderService],

    exports: [OrderService],
})
export class OrderModule {}
