import {
    Controller,
    Param,
    Get,
    Post,
    Put,
    Body,
    Query,
    Req,
    Header,
    HttpCode,
    HttpStatus,
    UseInterceptors,
    UploadedFile,
    UnauthorizedException,
    BadRequestException,
} from "@nestjs/common";

import {
    ApiTags,
    ApiBearerAuth,
    ApiOperation,
    ApiConsumes,
    ApiBody,
} from "@nestjs/swagger";

import { FileInterceptor } from "@nestjs/platform-express";

import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";

import { z } from "zod";

import { PaymentService } from "./payment.service";

import {
    StopPaymentSchema,
    ResumePaymentSchema,
    PaymentLogQuerySchema,
} from "./dto/payment.dto";

type AuthRequest = {
    user?: {
        id?: string;
    };
};

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);

    if (!result.success) {
        throw new BadRequestException(
            result.error.issues
                .map(
                    (issue) =>
                        `${issue.path.join(".") || "参数"}: ${issue.message}`,
                )
                .join("；"),
        );
    }

    return result.data;
}

@ApiTags("Admin Payment")
@ApiBearerAuth()
@AccessTo(Role.ADMIN)
@Controller("admin/payment")
export class PaymentAdminController {
    constructor(private readonly paymentService: PaymentService) {}

    private getUserId(req: AuthRequest): string {
        if (!req.user?.id) {
            throw new UnauthorizedException("请先登录");
        }

        return req.user.id;
    }

    // ======================================
    // 获取支付配置
    // ======================================

    @Get("config")
    @Header("Cache-Control", "private, no-store")
    @ApiOperation({
        summary: "获取商城支付配置",
    })
    getConfig() {
        return this.paymentService.getAdminConfig();
    }

    // ======================================
    // 上传或更换收款二维码
    // ======================================

    @Put("qrcode")
    @Header("Cache-Control", "private, no-store")
    @ApiOperation({
        summary: "上传或更换微信收款二维码",
    })
    @ApiConsumes("multipart/form-data")
    @ApiBody({
        schema: {
            type: "object",
            required: ["qrcode"],
            properties: {
                qrcode: {
                    type: "string",
                    format: "binary",
                },
            },
        },
    })
    @UseInterceptors(
        FileInterceptor("qrcode", {
            limits: {
                fileSize: 2 * 1024 * 1024,
                files: 1,
                fields: 0,
            },
        }),
    )
    uploadQrcode(
        @Req() req: AuthRequest,

        @UploadedFile()
        file: Express.Multer.File,
    ) {
        return this.paymentService.uploadQrcode(this.getUserId(req), file);
    }

    // ======================================
    // 紧急停止收款
    // ======================================

    @Post("stop")
    @Header("Cache-Control", "private, no-store")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "紧急停止商城收款",
    })
    @ApiBody({
        schema: {
            type: "object",
            required: ["reason"],
            properties: {
                reason: {
                    type: "string",
                    example: "收款系统临时维护，请稍后再试",
                },
            },
        },
    })
    stopPayment(@Req() req: AuthRequest, @Body() raw: unknown) {
        const dto = parse(StopPaymentSchema, raw);

        return this.paymentService.stopPayment(this.getUserId(req), dto.reason);
    }

    // ======================================
    // 恢复收款
    // ======================================

    @Post("resume")
    @Header("Cache-Control", "private, no-store")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "恢复商城收款",
    })
    @ApiBody({
        schema: {
            type: "object",
            required: ["version"],
            properties: {
                version: {
                    type: "integer",
                    example: 2,
                },
            },
        },
    })
    resumePayment(@Req() req: AuthRequest, @Body() raw: unknown) {
        const dto = parse(ResumePaymentSchema, raw);

        return this.paymentService.resumePayment(
            this.getUserId(req),
            dto.version,
        );
    }

    // ======================================
    // 支付操作日志
    // ======================================


    @Put("channels/:method/qrcode")
    @Header("Cache-Control", "private, no-store")
    @ApiConsumes("multipart/form-data")
    @UseInterceptors(
        FileInterceptor("qrcode", {
            limits: {
                fileSize: 2 * 1024 * 1024,
                files: 1,
                fields: 0,
            },
        }),
    )
    async uploadChannelQrcode(
        @Req() req: AuthRequest,
        @Param("method") method: string,
        @UploadedFile() file: Express.Multer.File,
    ) {
        return this.paymentService.uploadQrcode(
            this.getUserId(req),
            file,
            method,
        );
    }

    @Post("channels/:method/stop")
    @HttpCode(HttpStatus.OK)
    @Header("Cache-Control", "private, no-store")
    async stopChannel(
        @Req() req: AuthRequest,
        @Param("method") method: string,
        @Body() raw: unknown,
    ) {
        const dto = parse(StopPaymentSchema, raw);

        return this.paymentService.stopChannel(
            this.getUserId(req),
            method,
            dto.reason,
        );
    }

    @Post("channels/:method/resume")
    @HttpCode(HttpStatus.OK)
    @Header("Cache-Control", "private, no-store")
    async resumeChannel(
        @Req() req: AuthRequest,
        @Param("method") method: string,
        @Body() raw: unknown,
    ) {
        const dto = parse(ResumePaymentSchema, raw);

        return this.paymentService.resumeChannel(
            this.getUserId(req),
            method,
            dto.version,
        );
    }

    @Get("logs")
    @Header("Cache-Control", "private, no-store")
    @ApiOperation({
        summary: "获取支付管理操作日志",
    })
    getLogs(@Query() raw: unknown) {
        const query = parse(PaymentLogQuerySchema, raw);

        return this.paymentService.getLogs(query);
    }
}
