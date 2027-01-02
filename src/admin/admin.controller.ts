import {
    BadRequestException,
    Body,
    ConflictException,
    Controller,
    Get,
    Header,
    HttpCode,
    HttpStatus,
    NotFoundException,
    Param,
    ParseUUIDPipe,
    Post,
    Put,
    Query,
    Req,
    Res,
    UnauthorizedException,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { PrismaService } from "@src/prisma/prisma.service";
import type { Response } from "express";
import { readFile, realpath, stat } from "node:fs/promises";
import { join, sep } from "node:path";

type AuthRequest = { user?: { id?: string } };
const MAX_STOCK = 2_000_000_000;
const WARNING_STOCK = 5;
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
    const result = schema.safeParse(value);
    if (!result.success) {
        throw new BadRequestException(
            result.error.issues
                .map((i) => `${i.path.join(".") || "参数"}: ${i.message}`)
                .join("；"),
        );
    }
    return result.data;
}
const pagination = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});
const productQuery = pagination.extend({
    brandId: z.uuid().optional(),
    q: z.string().trim().max(255).default(""),
    low: z.enum(["true", "false"]).optional(),
});
const productSchema = z.object({
    brandId: z.uuid().nullable().optional(),
    title: z.string().trim().min(2).max(255),
    description: z.string().trim().min(2).max(255),
    type: z.string().trim().min(2).max(255),
    srcUrl: z.string().trim().min(2).max(255),
    videoUrl: z.string().trim().min(2).max(255),
    gallery: z.array(z.string().trim().min(2).max(255)).min(2).max(255),
    price: z.number().finite().min(0).max(99999999),
    rating: z.number().finite().min(0).max(5),
    state: z.number().int().min(0).max(1000),
    specs: z.array(z.json()).max(100),
    flavor: z.array(z.json()).max(100),
    discount: z.object({
        amount: z.number().finite().min(0).max(99999999),
        percentage: z.number().finite().min(0).max(100),
    }),
});
const adjustmentSchema = z.object({
    quantity: z
        .number()
        .int()
        .min(-1000000)
        .max(1000000)
        .refine((v) => v !== 0, "库存变动数量不能为 0"),
    remark: z.string().trim().min(1).max(200),
});

@ApiTags("Admin Operations")
@ApiBearerAuth()
@AccessTo(Role.ADMIN)
@Controller("admin")
export class AdminController {
    constructor(private readonly prisma: PrismaService) {}

    private async validateProductBrand(
        brandId?: string | null,
        currentBrandId?: string | null,
    ) {
        if (!brandId) return;

        const brand = await this.prisma.brand.findUnique({
            where: { id: brandId },
            select: {
                id: true,
                enabled: true,
            },
        });

        if (!brand) {
            throw new BadRequestException("所选品牌不存在");
        }

        if (!brand.enabled && brandId !== currentBrandId) {
            throw new BadRequestException("所选品牌已停用");
        }
    }

    private userId(req: AuthRequest) {
        if (!req.user?.id) throw new UnauthorizedException("请先登录");
        return req.user.id;
    }

    @Get("me")
    @Header("Cache-Control", "private, no-store")
    async me(@Req() req: AuthRequest) {
        const user = await this.prisma.user.findUnique({
            where: { id: this.userId(req) },
            select: { id: true, username: true, phone: true, role: true },
        });
        if (!user) throw new UnauthorizedException("用户不存在");
        return user;
    }

    @Get("dashboard")
    @Header("Cache-Control", "private, no-store")
    async dashboard() {
        const [
            unpaid,
            tobeverified,
            pending,
            shipping,
            completed,
            cancelled,
            productCount,
            lowStock,
            stock,
        ] = await this.prisma.$transaction([
            // 未支付
            this.prisma.order.count({
                where: { status: "UNPAID" },
            }),

            // 待核验
            this.prisma.order.count({
                where: { status: "TOBEVERIFIED" },
            }),

            // 待发货
            this.prisma.order.count({
                where: { status: "PENDING" },
            }),

            // 待收货
            this.prisma.order.count({
                where: { status: "SHIPPING" },
            }),

            // 已完成
            this.prisma.order.count({
                where: { status: "COMPLETED" },
            }),

            // 已取消
            this.prisma.order.count({
                where: { status: "CANCELLED" },
            }),

            // 商品总数量
            this.prisma.product.count(),

            // 低库存商品数量
            this.prisma.product.count({
                where: {
                    stock: {
                        lte: WARNING_STOCK,
                    },
                },
            }),

            // 库存总量
            this.prisma.product.aggregate({
                _sum: {
                    stock: true,
                },
            }),
        ]);

        return {
            statuses: {
                UNPAID: unpaid,
                TOBEVERIFIED: tobeverified,
                PENDING: pending,
                SHIPPING: shipping,
                COMPLETED: completed,
                CANCELLED: cancelled,
            },
            productCount,
            lowStock,
            totalStock: stock._sum.stock ?? 0,
        };
    }
    // 补足现有订单 DTO 可能省略的付款凭证信息，不对外公开存储路径
    @Get("orders/:id/review")
    @Header("Cache-Control", "private, no-store")
    async review(@Param("id", new ParseUUIDPipe()) id: string) {
        const order = await this.prisma.order.findUnique({
            where: { id },
            select: {
                transactionNo: true,
                paymentSubmittedAt: true,
                paymentProofUrl: true,
            },
        });
        if (!order) throw new NotFoundException("订单不存在");
        return {
            transactionNo: order.transactionNo,
            paymentSubmittedAt: order.paymentSubmittedAt?.toISOString() ?? null,
            hasProof: Boolean(order.paymentProofUrl),
        };
    }

    @Get("orders/:id/payment-proof")
    async proof(
        @Param("id", new ParseUUIDPipe()) id: string,
        @Res() res: Response,
    ) {
        const order = await this.prisma.order.findUnique({
            where: { id },
            select: { paymentProofUrl: true },
        });
        if (!order?.paymentProofUrl)
            throw new NotFoundException("订单没有付款凭证");
        // 只接受上传接口随机生成的文件标识，禁止路径穿越和任意文件读取
        const match =
            /^payment-proofs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp))$/i.exec(
                order.paymentProofUrl,
            );
        if (!match) throw new NotFoundException("付款凭证格式异常");
        let buffer: Buffer;
        try {
            const dir = await realpath(
                join(process.cwd(), "private-uploads", "payment-proofs"),
            );
            const file = await realpath(join(dir, match[1]));
            if (!file.startsWith(dir + sep)) throw new Error("invalid path");
            const info = await stat(file);
            if (!info.isFile() || info.size > 10 * 1024 * 1024)
                throw new Error("invalid size");
            buffer = await readFile(file);
            if (buffer.length > 10 * 1024 * 1024)
                throw new Error("invalid size");
        } catch {
            throw new NotFoundException("付款凭证文件不存在或无法读取");
        }
        const extension = match[2].toLowerCase();
        const mime =
            extension === "jpg"
                ? "image/jpeg"
                : extension === "png"
                ? "image/png"
                : "image/webp";
        // 私有图片仅通过已认证请求返回
        res.setHeader("Content-Type", mime);
        res.setHeader("Cache-Control", "private, no-store");
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.send(buffer);
    }

    @Get("products")
    @Header("Cache-Control", "private, no-store")
    async products(@Query() raw: unknown) {
        const { page, limit, q, low, brandId } =
            parse(productQuery, raw);
        const where: Prisma.ProductWhereInput = {};

        if (brandId) {
            where.brandId = brandId;
        }
        if (q)
            where.OR = [
                { title: { contains: q, mode: "insensitive" } },
                { type: { contains: q, mode: "insensitive" } },
            ];
        if (low === "true") where.stock = { lte: WARNING_STOCK };
        const [items, total] = await this.prisma.$transaction([
            this.prisma.product.findMany({
                where,
                include: {
                    brand: true,
                },
                skip: (page - 1) * limit,
                take: limit,
                orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
            }),
            this.prisma.product.count({ where }),
        ]);
        return { items, total, page, limit };
    }

    @Post("products")
    async createProduct(@Body() raw: unknown) {
        const data = parse(productSchema, raw);

        await this.validateProductBrand(data.brandId);

        return this.prisma.product.create({
            data: {
                ...data,
                stock: 0,
            },
            include: {
                brand: true,
            },
        });
    }

    @Put("products/:id")
    async updateProduct(
        @Param("id", new ParseUUIDPipe()) id: string,
        @Body() raw: unknown,
    ) {
        const data = parse(productSchema, raw);

        const current = await this.prisma.product.findUnique({
            where: { id },
            select: {
                id: true,
                brandId: true,
            },
        });

        if (!current) {
            throw new NotFoundException("商品不存在");
        }

        await this.validateProductBrand(
            data.brandId,
            current.brandId,
        );

        const result = await this.prisma.product.updateMany({
            where: { id },
            data,
        });
        if (result.count !== 1) throw new NotFoundException("商品不存在");
        return this.prisma.product.findUniqueOrThrow({
            where: { id },
            include: {
                brand: true,
            },
        });
    }

    @Post("inventory/:id/adjust")
    @HttpCode(HttpStatus.OK)
    async adjust(
        @Req() req: AuthRequest,
        @Param("id", new ParseUUIDPipe()) id: string,
        @Body() raw: unknown,
    ) {
        const operatorId = this.userId(req);
        const { quantity, remark } = parse(adjustmentSchema, raw);
        return this.prisma.$transaction(async (tx) => {
            // 条件更新与流水写入在同一事务中：并发出库不会出现负库存
            const result = await tx.product.updateMany({
                where: {
                    id,
                    stock:
                        quantity < 0
                            ? { gte: -quantity }
                            : { lte: MAX_STOCK - quantity },
                },
                data: { stock: { increment: quantity } },
            });
            if (result.count !== 1) {
                const exists = await tx.product.findUnique({
                    where: { id },
                    select: { id: true },
                });
                if (!exists) throw new NotFoundException("商品不存在");
                throw new ConflictException("库存不足或超过库存上限");
            }
            const product = await tx.product.findUniqueOrThrow({
                where: { id },
                select: { id: true, title: true, stock: true },
            });
            const log = await tx.inventoryLog.create({
                data: {
                    productId: id,
                    productTitle: product.title,
                    operatorId,
                    quantity,
                    beforeStock: product.stock - quantity,
                    afterStock: product.stock,
                    remark,
                },
            });
            return { product, log };
        });
    }

    @Get("inventory/logs")
    @Header("Cache-Control", "private, no-store")
    async logs(@Query() raw: unknown) {
        const { page, limit } = parse(pagination, raw);
        const [items, total] = await this.prisma.$transaction([
            this.prisma.inventoryLog.findMany({
                skip: (page - 1) * limit,
                take: limit,
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            }),
            this.prisma.inventoryLog.count(),
        ]);
        return { items, total, page, limit };
    }
}
