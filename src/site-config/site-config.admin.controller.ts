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
            themeMode: z.enum(["classic", "newyear", "custom"]).optional(),
            themePrimary: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            themeAccent: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            themeBackground: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            themeCard: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            navBackground: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            navActive: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            navText: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            navActiveText: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
            navIconSize: z.number().int().min(18).max(40).optional(),
            festivalEnabled: z.boolean().optional(),
            festivalWidth: z.number().int().min(24).max(150).optional(),
            festivalTop: z.number().int().min(0).max(200).optional(),
            festivalOpacity: z.number().int().min(10).max(100).optional(),
            festivalScope: z.enum(["home", "all"]).optional(),
            festivalTitle: z.string().max(40).optional(),
            festivalSubtitle: z.string().max(80).optional(),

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
