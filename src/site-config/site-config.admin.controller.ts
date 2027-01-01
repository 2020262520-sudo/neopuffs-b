import {
    Controller,
    Get,
    Patch,
    Put,
    Delete,
    Param,
    Body,
    Req,
    UploadedFile,
    UseInterceptors,
    BadRequestException,
} from "@nestjs/common";

import { FileInterceptor } from "@nestjs/platform-express";
import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { z } from "zod";

import { SiteConfigService } from "./site-config.service";

type AuthRequest = {
    user: { id: string };
};

@AccessTo(Role.ADMIN)
@Controller("admin/site-config")
export class SiteConfigAdminController {
    constructor(private readonly service: SiteConfigService) {}

    @Get()
    config(@Req() req: AuthRequest) {
        return this.service.getAdminConfig(req.user.id);
    }

    @Patch()
    update(
        @Req() req: AuthRequest,
        @Body() raw: unknown,
    ) {
        const result = z.object({
            siteName: z.string().trim().min(1).max(50),
            noticeEnabled: z.boolean(),
            noticeText: z.string().trim().max(200),
        }).safeParse(raw);

        if (!result.success) {
            throw new BadRequestException("网站配置参数错误");
        }

        return this.service.update(req.user.id, result.data);
    }

    @Put("assets/:key")
    @UseInterceptors(
        FileInterceptor("file", {
            limits: {
                fileSize: 5 * 1024 * 1024,
                files: 1,
                fields: 0,
            },
        }),
    )
    upload(
        @Req() req: AuthRequest,
        @Param("key") key: string,
        @UploadedFile() file: Express.Multer.File,
    ) {
        return this.service.upload(req.user.id, key, file);
    }

    @Delete("assets/:key")
    reset(
        @Req() req: AuthRequest,
        @Param("key") key: string,
    ) {
        return this.service.reset(req.user.id, key);
    }

    @Get("logs")
    logs(@Req() req: AuthRequest) {
        return this.service.logs(req.user.id);
    }
}
