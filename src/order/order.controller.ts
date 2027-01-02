import { queryLogistics } from "../logistics/logistics.service";
import {
    Controller,
    Get,
    Post,
    Body,
    Query,
    Param,
    Req,
    HttpCode,
    HttpStatus,
    ParseUUIDPipe,
    UnauthorizedException,
    BadRequestException,
    UseInterceptors,
    UploadedFile,
    Delete,
    Header,
} from "@nestjs/common";
import { PaymentService } from "@src/payment/payment.service";
import type { Express } from "express";
import {
    ApiTags,
    ApiOperation,
    ApiBearerAuth,
    ApiConsumes,
    ApiBody,
} from "@nestjs/swagger";

import { FileInterceptor } from "@nestjs/platform-express";

import { ZodResponse, ZodValidationPipe } from "nestjs-zod";

import { mkdir, writeFile, unlink } from "node:fs/promises";

import { join } from "node:path";
import { randomUUID } from "node:crypto";

import { OrderService } from "./order.service";

import { CreateOrderRequestDto } from "./dto/request/create-order.request";

import { QueryOrderRequestDto } from "./dto/request/query-order.request";

import {
    OrderResponseDto,
    OrderListResponseDto,
    OrderCountResponseDto,
} from "./dto/response/order.response";

interface AuthRequest {
    user?: {
        id: string;
        username: string;
        phone: string;
        role: string;
    };
}

@ApiTags("Order")
@ApiBearerAuth()
@Controller("orders")
export class OrderController {
    constructor(
        private readonly orderService: OrderService,
        private readonly paymentService: PaymentService,
    ) {}

    private getUserId(req: AuthRequest): string {
        if (!req.user?.id) {
            throw new UnauthorizedException("请先登录");
        }

        return req.user.id;
    }
    // ======================================
    // 获取订单支付二维码
    // ======================================

    @Header("Cache-Control", "private, no-store")
    @Get(":id/payment-qrcode")
    @ApiOperation({
        summary: "获取指定支付渠道的订单二维码",
    })
    async getPaymentQrcode(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,

        @Query("method")
        method: string = "WECHAT",
    ) {
        const userId = this.getUserId(req);

        const order = await this.orderService.getMyOrderDetail(
            userId,
            id,
        );

        if (order.status !== "UNPAID") {
            throw new BadRequestException(
                "当前订单状态不允许获取支付二维码",
            );
        }

        const payment =
            await this.paymentService.getActiveQrcode(method);

        return {
            success: true,
            paymentMethod: payment.paymentMethod,
            orderNo: order.orderNo,
            payableAmount: order.payableAmount,
            currency: order.currency,
            version: payment.version,
            globalVersion: payment.globalVersion,
            qrcode: payment.qrcode,
        };
    }

    // 创建订单
    @Post()
    @HttpCode(HttpStatus.CREATED)
    @ApiOperation({
        summary: "创建订单",
    })
    @ZodResponse({
        status: 201,
        type: OrderResponseDto,
    })
    createOrder(
        @Req() req: AuthRequest,

        @Body(new ZodValidationPipe())
        dto: CreateOrderRequestDto,
    ) {
        return this.orderService.createOrder(this.getUserId(req), dto);
    }

    // 查询个人订单
    @Get()
    @ApiOperation({
        summary: "查询我的订单",
    })
    @ZodResponse({
        status: 200,
        type: OrderListResponseDto,
    })
    getMyOrders(
        @Req() req: AuthRequest,

        @Query(new ZodValidationPipe())
        query: QueryOrderRequestDto,
    ) {
        return this.orderService.getMyOrders(this.getUserId(req), query);
    }

    // 查询各状态订单数量
    @Get("count")
    @ApiOperation({
        summary: "查询各状态订单数量",
    })
    @ZodResponse({
        status: 200,
        type: OrderCountResponseDto,
    })
    getOrderCount(@Req() req: AuthRequest) {
        return this.orderService.getOrderCount(this.getUserId(req));
    }

    // 查询订单详情
    @Get(":id")
    @ApiOperation({
        summary: "查询我的订单详情",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    getOrderDetail(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        return this.orderService.getMyOrderDetail(this.getUserId(req), id);
    }

    // ======================================
    // 提交付款凭证
    // UNPAID -> TOBEVERIFIED
    // ======================================

    @Post(":id/payment-proof")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "上传付款凭证并提交人工核验",
    })
    @ApiConsumes("multipart/form-data")
    @ApiBody({
        schema: {
            type: "object",
            required: [
                "paymentProof",
                "receiverName",
                "receiverPhone",
                "receiverAddress",
            ],
            properties: {
                paymentProof: {
                    type: "string",
                    format: "binary",
                },

                receiverName: {
                    type: "string",
                    description: "收货人姓名",
                },
                receiverPhone: {
                    type: "string",
                    description: "收货人联系电话",
                },
                receiverAddress: {
                    type: "string",
                    description: "完整收货地址",
                },
                remark: {
                    type: "string",
                    description: "订单备注",
                },
            },
        },
    })
    @UseInterceptors(
        FileInterceptor("paymentProof", {
            limits: {
                fileSize: 10 * 1024 * 1024,
                files: 1,
                fields: 5,
                fieldSize: 4096,
            },
        }),
    )
    async submitPaymentProof(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,

        @UploadedFile()
        file: Express.Multer.File,

        @Body("receiverName")
        receiverName: string,

        @Body("receiverPhone")
        receiverPhone: string,

        @Body("receiverAddress")
        receiverAddress: string,

        @Body("receiverRegion")
        receiverRegion?: string,

        @Body("remark")
        remark?: string,
    ) {
        const userId = this.getUserId(req);
        if (
            typeof receiverName !== "string" ||
            !receiverName.trim() ||
            receiverName.trim().length > 50
        ) {
            throw new BadRequestException("请输入有效的收货人姓名");
        }

        if (
            typeof receiverPhone !== "string" ||
            !/^1[3-9]\d{9}$/.test(receiverPhone.trim())
        ) {
            throw new BadRequestException("请输入正确的手机号码");
        }

        if (
            typeof receiverAddress !== "string" ||
            receiverAddress.trim().length < 5 ||
            receiverAddress.trim().length > 300
        ) {
            throw new BadRequestException("请输入完整的收货地址");
        }

        if (
            remark !== undefined &&
            (typeof remark !== "string" || remark.length > 200)
        ) {
            throw new BadRequestException("订单备注不能超过200字");
        }

        if (
            receiverRegion !== undefined &&
            (
                typeof receiverRegion !== "string" ||
                receiverRegion.trim().length > 100 ||
                (
                    receiverRegion.trim() &&
                    !receiverAddress.trim().startsWith(
                        receiverRegion.trim() + " "
                    )
                )
            )
        ) {
            throw new BadRequestException("收货地区格式错误");
        }

        if (!file?.buffer?.length) {
            throw new BadRequestException("请上传付款截图");
        }

        // 根据文件头判断图片格式
        const buffer = file.buffer;

        let extension: string;

        if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
            extension = ".jpg";
        } else if (
            buffer
                .subarray(0, 8)
                .equals(
                    Buffer.from([
                        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
                    ]),
                )
        ) {
            extension = ".png";
        } else if (
            buffer.toString("ascii", 0, 4) === "RIFF" &&
            buffer.toString("ascii", 8, 12) === "WEBP"
        ) {
            extension = ".webp";
        } else {
            throw new BadRequestException("仅支持 JPG、PNG、WEBP 图片");
        }

        // 验证订单归属
        const order = await this.orderService.getMyOrderDetail(userId, id);

        if (order.status !== "UNPAID") {
            throw new BadRequestException("当前订单状态不允许提交付款凭证");
        }

        // 创建私有存储目录
        const uploadDir = join(
            process.cwd(),
            "private-uploads",
            "payment-proofs",
        );

        await mkdir(uploadDir, {
            recursive: true,
            mode: 0o700,
        });

        // 随机生成文件名
        const filename = `${randomUUID()}${extension}`;

        const filePath = join(uploadDir, filename);

        // 保存图片
        await writeFile(filePath, buffer, {
            flag: "wx",
            mode: 0o600,
        });

        // 数据库保存私有文件存储标识
        const paymentProofUrl = `payment-proofs/${filename}`;

        try {
            return await this.orderService.submitPaymentProof(
                userId,
                id,
                paymentProofUrl,
                {
                    receiverName: receiverName.trim(),
                    receiverPhone: receiverPhone.trim(),
                    receiverAddress: receiverAddress.trim(),
                    receiverRegion: receiverRegion?.trim() || "",
                    remark: remark?.trim() || null,
                },
            );
        } catch (error) {
            await unlink(filePath).catch(() => undefined);

            throw error;
        }
    }

    // 取消订单
    @Post(":id/cancel")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "取消未付款订单",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    cancelOrder(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        return this.orderService.cancelOrder(this.getUserId(req), id);
    }
    @Delete(":id")
    async deleteOrder(@Param("id") id: string, @Req() req: any) {
        return this.orderService.deleteOrder(req.user.id, id);
    }
    // 确认收货
    @Post(":id/confirm")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "确认收货",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    confirmOrder(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        return this.orderService.confirmOrder(this.getUserId(req), id);
    }

    // 查询订单最新物流动态
    @Header("Cache-Control", "private, no-store")
    @Get(":id/logistics")
    @ApiOperation({
        summary: "查询订单最新物流动态",
    })
    async getOrderLogistics(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        const order =
            await this.orderService.getMyOrderDetail(
                this.getUserId(req),
                id,
            );

        if (
            !order.trackingNo ||
            !order.receiverPhone ||
            !["SHIPPING", "COMPLETED"].includes(order.status)
        ) {
            return {
                status: "empty",
                latest: null,
                queriedAt: new Date().toISOString(),
                stale: false,
            };
        }

        return queryLogistics(
            order.trackingNo,
            order.receiverPhone,
            order.shippingCompany,
        );
    }

}
