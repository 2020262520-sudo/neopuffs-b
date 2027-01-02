import {
    UseInterceptors,
    UploadedFiles,
    StreamableFile,
    NotFoundException,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import type { Express } from "express";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
    saveEvidence,
    removeEvidence,
    evidenceDir,
} from "./evidence";

import {
    Controller,
    Get,
    Post,
    Patch,
    Param,
    Query,
    Body,
    Req,
    ParseUUIDPipe,
    BadRequestException,
    UnauthorizedException,
    Header,
} from "@nestjs/common";

import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { z } from "zod";

import { AfterSaleService } from "./after-sale.service";

type AuthRequest = {
    user?: { id?: string };
};

function uid(req: AuthRequest) {
    if (!req.user?.id) {
        throw new UnauthorizedException("请先登录");
    }
    return req.user.id;
}

@Controller("orders/:orderId/after-sale")
export class AfterSaleController {
    constructor(private readonly service: AfterSaleService) {}

    @Get()
    @Header("Cache-Control", "private, no-store")
    get(
        @Req() req: AuthRequest,
        @Param("orderId", ParseUUIDPipe) orderId: string,
    ) {
        return this.service.getMine(uid(req), orderId);
    }

    @Post()
    @UseInterceptors(
        FilesInterceptor("evidence", 6, {
            limits: {
                files: 6,
                fileSize: 50 * 1024 * 1024,
                fields: 2,
                fieldSize: 4096,
                parts: 8,
            },
        })
    )
    async create(
        @Req() req: AuthRequest,
        @Param("orderId", ParseUUIDPipe) orderId: string,
        @Body() body: unknown,
        @UploadedFiles() files: Express.Multer.File[],
    ) {
        const result = z.object({
            reason: z.string().trim().min(1).max(50),
            description: z.string().trim().min(1).max(500),
        }).safeParse(body);

        if (!result.success) {
            throw new BadRequestException("请填写有效的售后原因和描述");
        }

        const userId = uid(req);

        const info = await this.service.getMine(
            userId,
            orderId,
        );

        if (!info.eligible) {
            throw new BadRequestException(
                "当前订单不允许申请售后"
            );
        }

        const evidence = await saveEvidence(files);

        try {
            return await this.service.create(
                userId,
                orderId,
                result.data.reason,
                result.data.description,
                evidence,
            );
        } catch (error) {
            await removeEvidence(evidence);
            throw error;
        }
    }
}

@AccessTo(Role.ADMIN)
@Controller("admin/after-sales")
export class AfterSaleAdminController {
    constructor(private readonly service: AfterSaleService) {}

    @Get()
    @Header("Cache-Control", "private, no-store")
    list(
        @Req() req: AuthRequest,
        @Query("page") page = "1",
    ) {
        const value = Number(page);

        if (!Number.isSafeInteger(value) || value < 1 || value > 100000) {
            throw new BadRequestException("分页参数错误");
        }

        return this.service.list(uid(req), value);
    }

    @Patch(":id")
    handle(
        @Req() req: AuthRequest,
        @Param("id", ParseUUIDPipe) id: string,
        @Body() body: unknown,
    ) {
        const result = z.object({
            status: z.enum([
                "PROCESSING",
                "RESOLVED",
                "REJECTED",
            ]),
            reply: z.string().trim().max(500).default(""),
        }).safeParse(body);

        if (!result.success) {
            throw new BadRequestException("售后处理参数错误");
        }

        return this.service.handle(
            uid(req),
            id,
            result.data.status,
            result.data.reply,
        );
    }
}


async function streamEvidence(
    file: {
        filename: string;
        mimeType: string;
    },
) {
    if (!/^[0-9a-f-]{36}\\.(webp|mp4|mov)$/.test(file.filename)) {
        throw new NotFoundException("凭证不存在");
    }

    let buffer: Buffer;

    try {
        buffer = await readFile(
            join(evidenceDir, file.filename)
        );
    } catch {
        throw new NotFoundException("凭证文件不存在");
    }

    return new StreamableFile(buffer, {
        type: file.mimeType,
        length: buffer.length,
        disposition: "inline",
    });
}

@Controller("after-sales/evidence")
export class AfterSaleEvidenceController {
    constructor(private readonly service: AfterSaleService) {}

    @Get(":id")
    @Header("Cache-Control", "private, no-store")
    @Header("X-Content-Type-Options", "nosniff")
    async get(
        @Req() req: AuthRequest,
        @Param("id", ParseUUIDPipe) id: string,
    ) {
        return streamEvidence(
            await this.service.getEvidence(uid(req), id)
        );
    }
}

@AccessTo(Role.ADMIN)
@Controller("admin/after-sales/evidence")
export class AfterSaleEvidenceAdminController {
    constructor(private readonly service: AfterSaleService) {}

    @Get(":id")
    @Header("Cache-Control", "private, no-store")
    @Header("X-Content-Type-Options", "nosniff")
    async get(
        @Req() req: AuthRequest,
        @Param("id", ParseUUIDPipe) id: string,
    ) {
        return streamEvidence(
            await this.service.getEvidence(uid(req), id, true)
        );
    }
}
