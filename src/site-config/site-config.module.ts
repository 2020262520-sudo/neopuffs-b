import { Module } from "@nestjs/common";
import { PrismaModule } from "@src/prisma/prisma.module";

import { SiteConfigService } from "./site-config.service";
import { SiteConfigController } from "./site-config.controller";
import { SiteConfigAdminController } from "./site-config.admin.controller";

@Module({
    imports: [PrismaModule],
    providers: [SiteConfigService],
    controllers: [
        SiteConfigController,
        SiteConfigAdminController,
    ],
})
export class SiteConfigModule {}
