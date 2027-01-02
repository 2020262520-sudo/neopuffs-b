import { BrandModule } from "./brand/brand.module";
import { AfterSaleModule } from "./after-sale/after-sale.module";
import { SiteConfigModule } from "./site-config/site-config.module";
import { AdminModule } from "./admin/admin.module";

import { MiddlewareConsumer, Module, NestModule } from "@nestjs/common";

import { APP_GUARD } from "@nestjs/core";

import { AuthModule } from "./auth/auth.module";

import { AccessTokenGuard } from "./auth/guards/access-token.guard";

import { CrudSampleModule } from "./crud-sample/crud-sample.module";

import { HealthModule } from "./health/health.module";

import { LoggerMiddleware } from "./middleware/logger.middleware";

import { PrismaModule } from "./prisma/prisma.module";

import { UserModule } from "./user/user.module";

import { ProductModule } from "./product/product.module";

import { OrderModule } from "@src/order/order.module";

import { PaymentModule } from "@src/payment/payment.module";

@Module({
    imports: [
        AdminModule,
        PrismaModule,
        AuthModule,
        HealthModule,
        CrudSampleModule,
        UserModule,
        ProductModule,
        BrandModule,
        OrderModule,
        AfterSaleModule,
        PaymentModule,
        SiteConfigModule,
    ],

    providers: [
        {
            provide: APP_GUARD,
            useClass: AccessTokenGuard,
        },
    ],
})
export class AppModule implements NestModule {
    configure(consumer: MiddlewareConsumer) {
        consumer.apply(LoggerMiddleware).forRoutes("*");
    }
}
