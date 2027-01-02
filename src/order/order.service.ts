import { DispatchOrderRequestDto } from "./dto/request/dispatch-order.request";
import {
    Injectable,
    NotFoundException,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    UnauthorizedException,
} from "@nestjs/common";

import { Prisma, OrderStatus, Role } from "@prisma/client";

import { randomUUID, randomInt } from "node:crypto";

import { PrismaService } from "@src/prisma/prisma.service";

import { CreateOrderRequestDto } from "./dto/request/create-order.request";

import { QueryOrderRequestDto } from "./dto/request/query-order.request";

import { ShipOrderRequestDto } from "./dto/request/ship-order.request";
import {
    OrderResponseDto,
    OrderListResponseDto,
    OrderCountResponseDto,
} from "./dto/response/order.response";

type OrderWithItems = Prisma.OrderGetPayload<{
    include: {
        items: true;
    };
}>;

@Injectable()
export class OrderService {
    constructor(private readonly prisma: PrismaService) {}

    // ======================================
    // 生成订单编号
    // ======================================

    private generateOrderNo(): string {
        const date = new Date();

        const year = String(date.getFullYear()).slice(-2);
        const month = String(date.getMonth() + 1).padStart(2, "0");
        const day = String(date.getDate()).padStart(2, "0");

        const random = String(randomInt(0, 10000)).padStart(4, "0");

        return `NEOPUFF${year}${month}${day}${random}`;
    }
    // ======================================
    // 订单数据序列化
    // ======================================

    private serializeOrder(order: OrderWithItems): OrderResponseDto {
        return {
            ...order,

            dispatchSubmittedAt:
                order.dispatchSubmittedAt?.toISOString() ?? null,

            totalAmount: order.totalAmount.toFixed(2),

            discountAmount: order.discountAmount.toFixed(2),

            shippingFee: order.shippingFee.toFixed(2),

            payableAmount: order.payableAmount.toFixed(2),

            createdAt: order.createdAt.toISOString(),

            updatedAt: order.updatedAt.toISOString(),

            paidAt: order.paidAt?.toISOString() ?? null,

            shippedAt: order.shippedAt?.toISOString() ?? null,

            completedAt: order.completedAt?.toISOString() ?? null,

            cancelledAt: order.cancelledAt?.toISOString() ?? null,

            items: order.items.map((item) => ({
                ...item,

                unitPrice: item.unitPrice.toFixed(2),

                subtotal: item.subtotal.toFixed(2),

                createdAt: item.createdAt.toISOString(),
            })),
        };
    }

    // ======================================
    // 验证管理员权限
    // ======================================

    async assertAdmin(userId: string) {
        const user = await this.prisma.user.findUnique({
            where: {
                id: userId,
            },
            select: {
                role: true,
            },
        });

        if (!user) {
            throw new UnauthorizedException("用户不存在");
        }

        if (user.role !== Role.ADMIN) {
            throw new ForbiddenException("没有管理员操作权限");
        }
    }

    // ======================================
    // 创建订单
    // ======================================

    async createOrder(
        userId: string,
        dto: CreateOrderRequestDto,
    ): Promise<OrderResponseDto> {
        const order = await this.prisma.$transaction(async (tx) => {
            const user = await tx.user.findUnique({
                where: {
                    id: userId,
                },
                select: {
                    id: true,
                },
            });

            if (!user) {
                throw new UnauthorizedException("用户不存在");
            }

            // 获取全部商品 ID
            const productIds = [
                ...new Set(dto.items.map((item) => item.productId)),
            ];

            // 一次性查询商品
            const products = await tx.product.findMany({
                where: {
                    id: {
                        in: productIds,
                    },
                },
            });

            const productMap = new Map(
                products.map((product) => [product.id, product]),
            );

            let totalAmount = new Prisma.Decimal(0);

            const orderItems: Prisma.OrderItemUncheckedCreateWithoutOrderInput[] =
                [];

            for (const item of dto.items) {
                const product = productMap.get(item.productId);

                if (!product) {
                    throw new NotFoundException(
                        `商品不存在：${item.productId}`,
                    );
                }

                // 商品价格必须有效
                if (!Number.isFinite(product.price) || product.price < 0) {
                    throw new BadRequestException("商品价格异常");
                }

                // 获取商品配置中的合法口味
                const flavors = Array.isArray(product.flavor)
                    ? product.flavor.flatMap((entry) => {
                        if (
                            !entry ||
                            typeof entry !== "object" ||
                            Array.isArray(entry) ||
                            typeof entry.name !== "string" ||
                            !entry.name.trim()
                        ) {
                            return [];
                        }

                        return [{
                            name: entry.name.trim(),
                            enabled: entry.state !== false,
                        }];
                    })
                    : [];

                const requestedFlavor = item.flavor?.trim() || "";

                let selectedFlavor: string | null = null;

                // 有口味配置的商品必须选择口味
                if (flavors.length > 0) {
                    if (!requestedFlavor) {
                        throw new BadRequestException(
                            `请选择商品「${product.title}」的口味`,
                        );
                    }

                    const matched = flavors.find(
                        (entry) => entry.name === requestedFlavor,
                    );

                    if (!matched || !matched.enabled) {
                        throw new BadRequestException(
                            `商品「${product.title}」的口味「${requestedFlavor}」不存在或已停用`,
                        );
                    }

                    // 保存数据库中的正式口味名称
                    selectedFlavor = matched.name;

                } else if (requestedFlavor) {
                    throw new BadRequestException(
                        `商品「${product.title}」不支持该口味`,
                    );
                }

                // 从数据库获取价格
                const unitPrice = new Prisma.Decimal(
                    product.price.toString(),
                ).toDecimalPlaces(2);

                const subtotal = unitPrice.mul(item.quantity);

                totalAmount = totalAmount.plus(subtotal);

                // 保存商品快照
                orderItems.push({
                    productId: product.id,

                    productName: product.title,

                    productImage: product.srcUrl,

                    flavor: selectedFlavor,

                    unitPrice,

                    quantity: item.quantity,

                    subtotal,
                });
            }

            // 暂未接入优惠及运费规则
            const discountAmount = new Prisma.Decimal(0);

            const shippingFee = new Prisma.Decimal(0);

            const payableAmount = totalAmount
                .minus(discountAmount)
                .plus(shippingFee);

            // Decimal(12, 2) 最大金额
            if (payableAmount.greaterThan("9999999999.99")) {
                throw new BadRequestException("订单金额超过允许范围");
            }

            return tx.order.create({
                data: {
                    orderNo: this.generateOrderNo(),

                    userId,

                    status: OrderStatus.UNPAID,

                    totalAmount,

                    discountAmount,

                    shippingFee,

                    payableAmount,

                    currency: "CNY",

                    receiverName: dto.receiverName,

                    receiverPhone: dto.receiverPhone,

                    receiverAddress: dto.receiverAddress,

                    remark: dto.remark,

                    items: {
                        create: orderItems,
                    },
                },

                include: {
                    items: true,
                },
            });
        });

        return this.serializeOrder(order);
    }

    // ======================================
    // 通用分页查询
    // ======================================

    private async queryOrders(
        where: Prisma.OrderWhereInput,
        query: QueryOrderRequestDto,
    ): Promise<OrderListResponseDto> {
        const page = query.page ?? 1;
        const limit = query.limit ?? 10;

        const skip = (page - 1) * limit;

        const [items, total] = await this.prisma.$transaction(
            [
                this.prisma.order.findMany({
                    where,

                    skip,

                    take: limit,

                    orderBy: [{ createdAt: "desc" }, { id: "desc" }],

                    include: {
                        items: true,
                    },
                }),

                this.prisma.order.count({
                    where,
                }),
            ],
            {
                isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
            },
        );

        return {
            items: items.map((item) => this.serializeOrder(item)),

            total,

            page,

            limit,
        };
    }

    // ======================================
    // 用户查询自己的订单
    // ======================================

    private hideDispatchInfo(
        order: OrderResponseDto,
    ): OrderResponseDto {
        const result = { ...order };

        delete result.dispatchWarehouse;
        delete result.dispatchSubmittedAt;
        delete result.dispatchSubmittedBy;

        return result;
    }

    async getMyOrders(
        userId: string,
        query: QueryOrderRequestDto,
    ): Promise<OrderListResponseDto> {
        const where: Prisma.OrderWhereInput = {
            userId,
            deletedAt: null,
        };

        if (query.afterSale === "ACTIVE") {
            where.afterSalePending = true;
        } else if (query.status) {
            where.status = query.status;
            where.afterSalePending = false;
        }

        const result = await this.queryOrders(where, query);

        return {
            ...result,
            items: result.items.map(
                order => this.hideDispatchInfo(order),
            ),
        };
    }

    // ======================================
    // 用户查询订单数量
    // ======================================

    // 用户查询订单数量
    async getOrderCount(userId: string): Promise<OrderCountResponseDto> {
        const result = await this.prisma.order.groupBy({
            by: ["status", "afterSalePending"],

            where: {
                userId,
                deletedAt: null,
            },

            _count: {
                _all: true,
            },
        });

        const count: OrderCountResponseDto = {
            unpaid: 0,
            afterSale: 0,
            tobeverified: 0,
            pending: 0,
            shipping: 0,
            completed: 0,
            cancelled: 0,
        };

        for (const item of result) {
            if (item.afterSalePending) {
                count.afterSale += item._count._all;
                continue;
            }

            switch (item.status) {
                case OrderStatus.UNPAID:
                    count.unpaid = item._count._all;
                    break;

                case OrderStatus.TOBEVERIFIED:
                    count.tobeverified = item._count._all;
                    break;

                case OrderStatus.PENDING:
                    count.pending = item._count._all;
                    break;

                case OrderStatus.SHIPPING:
                    count.shipping = item._count._all;
                    break;

                case OrderStatus.COMPLETED:
                    count.completed = item._count._all;
                    break;

                case OrderStatus.CANCELLED:
                    count.cancelled = item._count._all;
                    break;
            }
        }

        return count;
    }
    // ======================================
    // 用户查询自己的订单详情
    // ======================================

    async getMyOrderDetail(
        userId: string,
        orderId: string,
    ): Promise<OrderResponseDto> {
        const order = await this.prisma.order.findFirst({
            where: {
                id: orderId,
                userId,
                deletedAt: null,
            },

            include: {
                items: true,
            },
        });

        if (!order) {
            throw new NotFoundException("订单不存在");
        }

        return this.hideDispatchInfo(this.serializeOrder(order));
    }

    // ======================================
    // 通用订单状态流转
    // ======================================

    private async transitionOrder(
        orderId: string,
        expectedStatus: OrderStatus,
        data: Prisma.OrderUpdateManyMutationInput,
        userId?: string,
    ): Promise<OrderResponseDto> {
        const order = await this.prisma.$transaction(async (tx) => {
            const where: Prisma.OrderWhereInput = {
                id: orderId,

                ...(userId !== undefined ? { userId, deletedAt: null } : {}),
            };

            // 原子更新：
            // 必须同时满足订单归属及当前状态
            const updated = await tx.order.updateMany({
                where: {
                    ...where,

                    status: expectedStatus,
                    ...(expectedStatus === OrderStatus.PENDING ||
                        expectedStatus === OrderStatus.SHIPPING
                        ? { afterSalePending: false }
                        : {}),

                },

                data,
            });

            if (updated.count !== 1) {
                const exists = await tx.order.findFirst({
                    where,

                    select: {
                        id: true,
                    },
                });

                if (!exists) {
                    throw new NotFoundException("订单不存在");
                }

                throw new ConflictException("当前订单状态不允许执行该操作");
            }

            return tx.order.findUniqueOrThrow({
                where: {
                    id: orderId,
                },

                include: {
                    items: true,
                },
            });
        });

        return this.serializeOrder(order);
    }

    // ======================================
    // 用户取消订单
    // UNPAID -> CANCELLED
    // ======================================

    async cancelOrder(
        userId: string,
        orderId: string,
    ): Promise<OrderResponseDto> {
        return this.transitionOrder(
            orderId,

            OrderStatus.UNPAID,

            {
                status: OrderStatus.CANCELLED,

                cancelledAt: new Date(),
            },

            userId,
        );
    }

    // ======================================
    // 用户确认收货
    // SHIPPING -> COMPLETED
    // ======================================

    async confirmOrder(
        userId: string,
        orderId: string,
    ): Promise<OrderResponseDto> {
        return this.transitionOrder(
            orderId,

            OrderStatus.SHIPPING,

            {
                status: OrderStatus.COMPLETED,

                completedAt: new Date(),
                autoCompleted: false,
            },

            userId,
        );
    }

    // ======================================
    // 管理员查询全部订单
    // ======================================

    async getAdminOrders(
        adminId: string,
        query: QueryOrderRequestDto,
    ): Promise<OrderListResponseDto> {
        await this.assertAdmin(adminId);

        const where: Prisma.OrderWhereInput = {};

        if (query.status) {
            where.status = query.status;
        }

        const keyword = query.keyword?.trim();

        if (keyword) {
            where.OR = [
                {
                    orderNo: {
                        contains: keyword,
                        mode: "insensitive",
                    },
                },
                {
                    receiverName: {
                        contains: keyword,
                        mode: "insensitive",
                    },
                },
                {
                    receiverPhone: {
                        contains: keyword,
                    },
                },
                {
                    trackingNo: {
                        contains: keyword,
                        mode: "insensitive",
                    },
                },
                {
                    dispatchWarehouse: {
                        contains: keyword,
                        mode: "insensitive",
                    },
                },
            ];
        }

        if (query.dispatchStatus) {
            where.status = OrderStatus.PENDING;

            where.dispatchSubmittedAt =
                query.dispatchStatus === "SUBMITTED"
                    ? { not: null }
                    : null;
        }

        return this.queryOrders(where, query);
    }

    // ======================================
    // 管理员查询订单详情
    // ======================================

    async getAdminOrderDetail(
        adminId: string,
        orderId: string,
    ): Promise<OrderResponseDto> {
        await this.assertAdmin(adminId);

        const order = await this.prisma.order.findUnique({
            where: {
                id: orderId,
            },

            include: {
                items: true,
            },
        });

        if (!order) {
            throw new NotFoundException("订单不存在");
        }

        return this.serializeOrder(order);
    }

    // ======================================
    // 管理员人工确认付款
    // UNPAID -> PENDING
    // ======================================

    async confirmPayment(
        adminId: string,
        orderId: string,
    ): Promise<OrderResponseDto> {
        await this.assertAdmin(adminId);

        await this.prisma.$transaction(async tx => {
            const order = await tx.order.findUnique({
                where: { id: orderId },
            });

            if (
                !order ||
                order.deletedAt ||
                order.status !== OrderStatus.TOBEVERIFIED ||
                order.verificationStatus === "REJECTED"
            ) {
                throw new BadRequestException(
                    "订单不可核验，请等待客户重新提交付款凭证",
                );
            }

            const result = await tx.order.updateMany({
                where: {
                    id: orderId,
                    status: OrderStatus.TOBEVERIFIED,
                    verificationVersion: order.verificationVersion,
                },
                data: {
                    status: OrderStatus.PENDING,
                    paidAt: new Date(),
                    verificationStatus: "PASSED",
                    verifiedAt: new Date(),
                    verifiedBy: adminId,
                    verificationVersion: { increment: 1 },
                },
            });

            if (result.count !== 1) {
                throw new BadRequestException("订单已变化，请刷新");
            }

            await tx.paymentVerificationLog.create({
                data: {
                    orderId,
                    action: "PASS",
                    operatorId: adminId,
                    paymentProofUrl: order.paymentProofUrl,
                    transactionNo: order.transactionNo,
                },
            });

            await tx.notification.create({
                data: {
                    title: "订单付款核验通过",
                    content: `订单 ${order.orderNo} 已完成付款核验，请等待发货。`,
                    level: "NORMAL",
                    orderId,
                    createdBy: adminId,
                    recipients: {
                        create: { userId: order.userId },
                    },
                },
            });
        });

        return this.getAdminOrderDetail(adminId, orderId);
    }
    // ======================================
    // 管理员发货
    // PENDING -> SHIPPING
    // ======================================

    // 提交代发，订单仍然保持待发货
    async submitDispatch(
        adminId: string,
        orderId: string,
        dto: DispatchOrderRequestDto,
    ): Promise<OrderResponseDto> {
        await this.assertAdmin(adminId);

        const warehouse = dto.warehouse.trim();

        if (!warehouse || warehouse.length > 100) {
            throw new BadRequestException("请输入有效的代发仓库");
        }

        const order = await this.prisma.$transaction(async (tx) => {
            const updated = await tx.order.updateMany({
                where: {
                    id: orderId,
                    status: OrderStatus.PENDING,
                    deletedAt: null,
                    dispatchSubmittedAt: null,
                    afterSalePending: false,
                },
                data: {
                    dispatchWarehouse: warehouse,
                    dispatchSubmittedAt: new Date(),
                    dispatchSubmittedBy: adminId,
                },
            });

            if (updated.count !== 1) {
                throw new ConflictException(
                    "订单已提交代发或当前状态不允许提交",
                );
            }

            return tx.order.findUniqueOrThrow({
                where: {
                    id: orderId,
                },
                include: {
                    items: true,
                },
            });
        });

        return this.serializeOrder(order);
    }

    async shipOrder(
        adminId: string,
        orderId: string,
        dto: ShipOrderRequestDto,
    ): Promise<OrderResponseDto> {
        await this.assertAdmin(adminId);

        return this.transitionOrder(
            orderId,

            OrderStatus.PENDING,

            {
                status: OrderStatus.SHIPPING,

                shippingCompany: dto.shippingCompany,

                trackingNo: dto.trackingNo,

                shippedAt: new Date(),
            },
        );
    }

    // 提交凭证
    // 提交付款凭证及收货信息
    async submitPaymentProof(
        userId: string,
        orderId: string,
        paymentProofUrl: string,
        receiver: {
            receiverName: string;
            receiverPhone: string;
            receiverAddress: string;
            receiverRegion?: string;
            remark?: string | null;
        },
    ) {
        const region = receiver.receiverRegion?.trim() || "";

        const detail = region
            ? receiver.receiverAddress.slice(region.length).trim()
            : receiver.receiverAddress.trim();

        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                return await this.prisma.$transaction(async tx => {
                    const result = await tx.order.updateMany({
                        where: {
                            id: orderId,
                            userId,
                            deletedAt: null,
                            status: OrderStatus.UNPAID,
                        },
                        data: {
                            paymentProofUrl,
                            transactionNo: null,
                            paymentSubmittedAt: new Date(),

                            receiverName: receiver.receiverName,
                            receiverPhone: receiver.receiverPhone,
                            receiverAddress: receiver.receiverAddress,
                            remark: receiver.remark ?? null,

                            status: OrderStatus.TOBEVERIFIED,
                        },
                    });

                    if (result.count !== 1) {
                        throw new BadRequestException(
                            "订单不存在或当前状态不允许提交付款凭证",
                        );
                    }

                    // 查找相同地址，避免重复保存
                    const address = await tx.userAddress.findFirst({
                        where: {
                            userId,
                            receiverName: receiver.receiverName,
                            receiverPhone: receiver.receiverPhone,
                            receiverRegion: region,
                            receiverAddress: detail,
                        },
                    });

                    // 取消之前的默认地址
                    await tx.userAddress.updateMany({
                        where: {
                            userId,
                            isDefault: true,
                        },
                        data: {
                            isDefault: false,
                        },
                    });

                    if (address) {
                        // 已存在：直接设置为默认地址
                        await tx.userAddress.update({
                            where: {
                                id: address.id,
                            },
                            data: {
                                isDefault: true,
                            },
                        });
                    } else {
                        // 新地址：自动添加并设置为默认地址
                        await tx.userAddress.create({
                            data: {
                                userId,
                                receiverName: receiver.receiverName,
                                receiverPhone: receiver.receiverPhone,
                                receiverRegion: region,
                                receiverAddress: detail,
                                isDefault: true,
                            },
                        });
                    }

                    return {
                        success: true,
                        status: OrderStatus.TOBEVERIFIED,
                        message: "付款凭证及收货信息提交成功，等待人工核验",
                    };
                }, {
                    isolationLevel: "Serializable",
                });
            } catch (error) {
                const code = (error as { code?: string })?.code;

                if (
                    attempt < 2 &&
                    ["P2034", "P2002"].includes(code || "")
                ) {
                    continue;
                }

                throw error;
            }
        }

        throw new BadRequestException("订单提交失败，请稍后重试");
    }

    async deleteOrder(userId: string, orderId: string) {
        const result = await this.prisma.order.updateMany({
            where: {
                id: orderId,
                userId,
                deletedAt: null,
                afterSalePending: false,
                status: {
                    in: ["CANCELLED", "COMPLETED"],
                },
            },
            data: {
                deletedAt: new Date(),
            },
        });

        if (result.count === 0) {
            throw new BadRequestException("订单不存在或当前状态不允许删除");
        }

        return {
            success: true,
        };
    }
}
