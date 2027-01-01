import {
    Controller,
    Get,
    Param,
    Header,
    Res,
    StreamableFile,
} from "@nestjs/common";

import type { Response } from "express";
import { IsPublic } from "@src/auth/decorators/is-public";
import { SiteConfigService } from "./site-config.service";

@Controller("site-config")
export class SiteConfigController {
    constructor(private readonly service: SiteConfigService) {}

    @IsPublic()
    @Get()
    @Header("Cache-Control", "no-store")
    config() {
        return this.service.getConfig();
    }

    @IsPublic()
    @Get("assets/:filename")
    @Header("Cache-Control", "public, max-age=31536000, immutable")
    @Header("X-Content-Type-Options", "nosniff")
    async asset(
        @Param("filename") filename: string,
        @Res({ passthrough: true }) res: Response,
    ) {
        const asset = await this.service.readAsset(filename);

        res.setHeader("Content-Type", asset.mimeType);

        return new StreamableFile(asset.buffer);
    }
}
