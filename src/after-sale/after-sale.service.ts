import type { EvidenceInput } from "./evidence";
import {
    Injectable,
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
} from "@nestjs/common";

import { PrismaService } from "@src/prisma/prisma.service";
import { Prisma } from "@prisma/client";

@Injectable()
export class AfterSaleService {
    constructor(private readonly prisma: PrismaService) {}

    private async assertAdmin(id: string) {
        const user = await this.prisma.user.findUnique({
            where: { id },
            select: { role: true },
        });

        if (user?.role !== "ADMIN") {
            throw new ForbiddenException("没有管理权限");
        }
    }

    async getMine(userId: string, orderId: string) {
        const order = await this.prisma.order.findFirst({
            where: { id: orderId, userId, deletedAt: null },
            include: {
                afterSales: {
                    include: { evidence: true },
                    orderBy: { createdAt: "desc" },
                },
            },
        });

        if (!order) {
            throw new NotFoundException("订单不存在");
        }

        const expiresAt = order.completedAt
            ? new Date(
                order.completedAt.getTime() + 72 * 3600000
            )
            : null;

        const eligible =
            order.status === "PENDING" ||
            order.status === "SHIPPING" ||
            (
                order.status === "COMPLETED" &&
                expiresAt !== null &&
                expiresAt.getTime() > Date.now()
            );

        return {
            eligible: eligible && !order.afterSalePending,
            pending: order.afterSalePending,
            expiresAt,
            items: order.afterSales,
        };
    }

    async create(
        userId: string,
        orderId: string,
        reason: string,
        description: string,
        evidence: EvidenceInput[],
    ) {
        if (!evidence.length) {
            throw new BadRequestException("必须上传售后凭证");
        }

        return this.prisma.$transaction(async tx => {
            const now = new Date();

            const cutoff = new Date(
                now.getTime() - 72 * 3600000
            );

            const updated = await tx.order.updateMany({
                where: {
                    id: orderId,
                    userId,
                    deletedAt: null,
                    afterSalePending: false,
                    OR: [
                        {
                            status: {
                                in: ["PENDING", "SHIPPING"],
                            },
                        },
                        {
                            status: "COMPLETED",
                            completedAt: { gt: cutoff },
                        },
                    ],
                },
                data: {
                    afterSalePending: true,
                },
            });

            if (updated.count !== 1) {
                throw new ConflictException(
                    "订单不符合售后条件或已有售后正在处理"
                );
            }

            return tx.afterSale.create({
                data: {
                    orderId,
                    reason,
                    description,
                    evidence: {
                        create: evidence,
                    },
                },
                include: { evidence: true },
            });
        });
    }

    async list(adminId: string, page: number) {
        await this.assertAdmin(adminId);

        const limit = 30;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.afterSale.findMany({
                skip: (page - 1) * limit,
                take: limit,
                orderBy: { createdAt: "desc" },
                include: {
                    evidence: true,
                    order: {
                        select: {
                            id: true,
                            orderNo: true,
                            status: true,
                            payableAmount: true,
                            receiverName: true,
                            receiverPhone: true,
                            receiverAddress: true,
                            items: true,
                        },
                    },
                },
            }),
            this.prisma.afterSale.count(),
        ]);

        return { items, total, page, limit };
    }

    async handle(
        adminId: string,
        id: string,
        status: "PROCESSING" | "RESOLVED" | "REJECTED",
        reply: string,
    ) {
        await this.assertAdmin(adminId);

        if (
            status !== "PROCESSING" &&
            !reply.trim()
        ) {
            throw new BadRequestException("请填写处理结果");
        }

        return this.prisma.$transaction(async tx => {
            const sale = await tx.afterSale.findUnique({
                where: { id },
            });

            if (!sale) {
                throw new NotFoundException("售后单不存在");
            }

            // 先锁定关联订单，保证订单与售后状态一致
            await tx.order.update({
                where: { id: sale.orderId },
                data: { afterSalePending: true },
            });

            const allowed: Prisma.AfterSaleWhereInput =
                status === "PROCESSING"
                    ? { status: "PENDING" }
                    : { status: { in: ["PENDING", "PROCESSING"] } };

            const updated = await tx.afterSale.updateMany({
                where: {
                    id,
                    ...allowed,
                },
                data: {
                    status,
                    reply,
                    handledBy: adminId,
                    handledAt: new Date(),
                },
            });

            if (updated.count !== 1) {
                throw new ConflictException("售后状态已发生变化");
            }

            if (status !== "PROCESSING") {
                await tx.order.update({
                    where: { id: sale.orderId },
                    data: { afterSalePending: false },
                });
            }

            return tx.afterSale.findUniqueOrThrow({
                where: { id },
            });
        });
    }

    async getEvidence(
        userId: string,
        evidenceId: string,
        admin = false,
    ) {
        if (admin) {
            await this.assertAdmin(userId);
        }

        const evidence = await this.prisma.afterSaleEvidence.findFirst({
            where: {
                id: evidenceId,
                ...(admin ? {} : {
                    afterSale: {
                        order: {
                            userId,
                        },
                    },
                }),
            },
        });

        if (!evidence) {
            throw new NotFoundException("凭证不存在");
        }

        return evidence;
    }
}
