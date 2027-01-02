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
    create(
        @Req() req: AuthRequest,
        @Param("orderId", ParseUUIDPipe) orderId: string,
        @Body() body: unknown,
    ) {
        const result = z.object({
            reason: z.string().trim().min(1).max(50),
            description: z.string().trim().min(1).max(500),
        }).safeParse(body);

        if (!result.success) {
            throw new BadRequestException("请填写有效的售后原因和描述");
        }

        return this.service.create(
            uid(req),
            orderId,
            result.data.reason,
            result.data.description,
        );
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
