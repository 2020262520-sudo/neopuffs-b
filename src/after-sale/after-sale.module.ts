import { Module } from "@nestjs/common";
import { PrismaModule } from "@src/prisma/prisma.module";

import { AfterSaleService } from "./after-sale.service";
import {
    AfterSaleController,
    AfterSaleAdminController,
    AfterSaleEvidenceController,
    AfterSaleEvidenceAdminController,
} from "./after-sale.controller";

@Module({
    imports: [PrismaModule],
    providers: [AfterSaleService],
    controllers: [
        AfterSaleController,
        AfterSaleAdminController,
    AfterSaleEvidenceController,
    AfterSaleEvidenceAdminController,
    ],
})
export class AfterSaleModule {}
