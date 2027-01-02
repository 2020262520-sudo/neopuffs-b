import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Query,
    Req,
    UploadedFile,
    UseInterceptors,
    BadRequestException,
    UnauthorizedException,
    NotFoundException,
    ConflictException,
    Header,
} from "@nestjs/common";

import { FileInterceptor } from "@nestjs/platform-express";
import { PrismaService } from "@src/prisma/prisma.service";
import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

const uploadOptions = {
    limits: {
        fileSize: 10 * 1024 * 1024,
        files: 1,
        fields: 8,
        fieldSize: 8192,
    },
};

interface AuthRequest {
    user?: {
        id: string;
        role: string;
    };
}

function userId(req: AuthRequest): string {
    if (!req.user?.id) {
        throw new UnauthorizedException("请先登录");
    }

    return req.user.id;
}

function requiredText(
    value: unknown,
    maxLength: number,
): string {
    if (
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > maxLength
    ) {
        throw new BadRequestException("内容不能为空或超出长度限制");
    }

    return value.trim();
}

async function normalizeImage(file: Express.Multer.File) {
    if (!file?.buffer) {
        throw new BadRequestException("请选择图片");
    }

    try {
        const image = sharp(file.buffer, {
            limitInputPixels: 25000000,
        });

        const metadata = await image.metadata();

        if (
            !metadata.format ||
            !["jpeg", "png", "webp"].includes(metadata.format)
        ) {
            throw new Error("invalid format");
        }

        return await image
            .rotate()
            .resize({
                width: 1800,
                height: 2400,
                fit: "inside",
                withoutEnlargement: true,
            })
            .jpeg({ quality: 85 })
            .toBuffer();
    } catch {
        throw new BadRequestException("图片格式不正确或图片已损坏");
    }
}

@Controller()
export class VerificationController {
    constructor(private readonly prisma: PrismaService) {}

    // 管理员设置默认引导图片
    @Post("admin/verification-guide")
    @AccessTo(Role.ADMIN)
    @UseInterceptors(FileInterceptor("image", uploadOptions))
    async saveGuide(
        @Req() req: AuthRequest,
        @UploadedFile() file: Express.Multer.File,
    ) {
        const buffer = await normalizeImage(file);

        const imageUrl =
            `data:image/jpeg;base64,${buffer.toString("base64")}`;

        await this.prisma.verificationGuide.upsert({
            where: { id: "default" },
            create: {
                id: "default",
                imageUrl,
                updatedBy: userId(req),
            },
            update: {
                imageUrl,
                updatedBy: userId(req),
            },
        });

        return { success: true };
    }

    @Get("admin/verification-guide")
    @AccessTo(Role.ADMIN)
    @Header("Cache-Control", "private, no-store")
    async getGuide() {
        return this.prisma.verificationGuide.findUnique({
            where: { id: "default" },
        });
    }

    // 核验不通过
    @Post("admin/orders/:id/reject-payment")
    @AccessTo(Role.ADMIN)
    @UseInterceptors(FileInterceptor("image", uploadOptions))
    async reject(
        @Req() req: AuthRequest,
        @Param("id") id: string,
        @Body("reason") rawReason: string,
        @UploadedFile() file?: Express.Multer.File,
    ) {
        const operatorId = userId(req);
        const reason = requiredText(rawReason, 1000);

        const guide = file
            ? `data:image/jpeg;base64,${(
                await normalizeImage(file)
            ).toString("base64")}`
            : (
                await this.prisma.verificationGuide.findUnique({
                    where: { id: "default" },
                })
            )?.imageUrl;

        if (!guide) {
            throw new BadRequestException(
                "请先上传默认付款引导图片，或为本次核验上传图片",
            );
        }

        return this.prisma.$transaction(async tx => {
            const order = await tx.order.findUnique({
                where: { id },
            });

            if (!order || order.deletedAt) {
                throw new NotFoundException("订单不存在");
            }

            if (
                order.status !== "TOBEVERIFIED" ||
                order.verificationStatus === "REJECTED"
            ) {
                throw new ConflictException("当前订单不可重复拒绝核验");
            }

            const changed = await tx.order.updateMany({
                where: {
                    id,
                    status: "TOBEVERIFIED",
                    verificationVersion: order.verificationVersion,
                },
                data: {
                    verificationStatus: "REJECTED",
                    verificationReason: reason,
                    verificationGuideUrl: guide,
                    verificationVersion: { increment: 1 },
                    verifiedAt: new Date(),
                    verifiedBy: operatorId,
                },
            });

            if (changed.count !== 1) {
                throw new ConflictException("订单已变化，请刷新");
            }

            await tx.paymentVerificationLog.create({
                data: {
                    orderId: id,
                    action: "REJECT",
                    operatorId,
                    reason,
                    paymentProofUrl: order.paymentProofUrl,
                    transactionNo: order.transactionNo,
                    guideImageUrl: guide,
                },
            });

            await tx.notification.create({
                data: {
                    title: "付款凭证核验未通过",
                    content: `订单 ${order.orderNo}：${reason}。请按照图片引导重新提交付款截图，无需重复付款。`,
                    level: "IMPORTANT",
                    orderId: id,
                    guideImageUrl: guide,
                    actionType: "RESUBMIT_PAYMENT",
                    createdBy: operatorId,
                    recipients: {
                        create: { userId: order.userId },
                    },
                },
            });

            return { success: true };
        });
    }

    // 查询核验状态，仅订单本人或管理员
    @Get("orders/:id/verification")
    @Header("Cache-Control", "private, no-store")
    async verification(
        @Req() req: AuthRequest,
        @Param("id") id: string,
    ) {
        const uid = userId(req);

        const order = await this.prisma.order.findFirst({
            where: {
                id,
                deletedAt: null,
                ...(req.user?.role === "ADMIN"
                    ? {}
                    : { userId: uid }),
            },
            select: {
                id: true,
                status: true,
                verificationStatus: true,
                verificationReason: true,
                verificationGuideUrl: true,
            },
        });

        if (!order) {
            throw new NotFoundException("订单不存在");
        }

        return order;
    }

    // 管理员查看核验历史
    @Get("admin/orders/:id/verification-logs")
    @AccessTo(Role.ADMIN)
    @Header("Cache-Control", "private, no-store")
    async logs(@Param("id") id: string) {
        return this.prisma.paymentVerificationLog.findMany({
            where: { orderId: id },
            orderBy: { createdAt: "desc" },
            select: {
                id: true,
                action: true,
                operatorId: true,
                reason: true,
                createdAt: true,
                transactionNo: true,
            },
        });
    }

    // 客户重新提交付款截图
    @Post("orders/:id/resubmit-payment")
    @UseInterceptors(
        FileInterceptor("paymentProof", uploadOptions),
    )
    async resubmit(
        @Req() req: AuthRequest,
        @Param("id") id: string,
        @UploadedFile() file: Express.Multer.File,
    ) {
        const uid = userId(req);

        const order = await this.prisma.order.findFirst({
            where: {
                id,
                userId: uid,
                deletedAt: null,
                status: "TOBEVERIFIED",
                verificationStatus: "REJECTED",
            },
        });

        if (!order) {
            throw new BadRequestException(
                "当前订单不允许重新提交付款凭证",
            );
        }

        const buffer = await normalizeImage(file);

        const filename = `${randomUUID()}.jpg`;

        const dir = join(
            process.cwd(),
            "private-uploads",
            "payment-proofs",
        );

        await mkdir(dir, { recursive: true, mode: 0o700 });

        const filepath = join(dir, filename);

        await writeFile(filepath, buffer, {
            mode: 0o600,
            flag: "wx",
        });

        const paymentProofUrl = `payment-proofs/${filename}`;

        try {
            return await this.prisma.$transaction(async tx => {
                const changed = await tx.order.updateMany({
                    where: {
                        id,
                        userId: uid,
                        deletedAt: null,
                        status: "TOBEVERIFIED",
                        verificationStatus: "REJECTED",
                        verificationVersion: order.verificationVersion,
                    },
                    data: {
                        paymentProofUrl,
                        paymentSubmittedAt: new Date(),
                        transactionNo: null,
                        verificationStatus: "RESUBMITTED",
                        verificationVersion: { increment: 1 },
                    },
                });

                if (changed.count !== 1) {
                    throw new ConflictException(
                        "订单状态已变化，请刷新",
                    );
                }

                await tx.paymentVerificationLog.create({
                    data: {
                        orderId: id,
                        action: "RESUBMIT",
                        operatorId: uid,
                        paymentProofUrl,
                    },
                });

                await tx.notificationRecipient.updateMany({
                    where: {
                        userId: uid,
                        notification: {
                            orderId: id,
                            actionType: "RESUBMIT_PAYMENT",
                        },
                    },
                    data: {
                        readAt: new Date(),
                        acknowledgedAt: new Date(),
                    },
                });

                await tx.notification.create({
                    data: {
                        title: "付款凭证已重新提交",
                        content: `订单 ${order.orderNo} 已重新提交付款凭证，请等待核验。`,
                        level: "NORMAL",
                        orderId: id,
                        recipients: {
                            create: { userId: uid },
                        },
                    },
                });

                return { success: true };
            });
        } catch (error) {
            await unlink(filepath).catch(() => undefined);
            throw error;
        }
    }

    // 用户通知中心
    @Get("notifications")
    @Header("Cache-Control", "private, no-store")
    async notifications(
        @Req() req: AuthRequest,
        @Query("page") rawPage?: string,
    ) {
        const uid = userId(req);
        const page = Math.max(
            1,
            Math.min(100000, Number(rawPage) || 1),
        );

        const where = {
            userId: uid,
            notification: { revokedAt: null },
        };

        const [items, total, unread] = await Promise.all([
            this.prisma.notificationRecipient.findMany({
                where,
                skip: (Math.floor(page) - 1) * 20,
                take: 20,
                orderBy: { createdAt: "desc" },
                include: {
                    notification: {
                        include: {
                            order: {
                                select: {
                                    verificationStatus: true,
                                },
                            },
                        },
                    },
                },
            }),
            this.prisma.notificationRecipient.count({ where }),
            this.prisma.notificationRecipient.count({
                where: { ...where, readAt: null },
            }),
        ]);

        return { items, total, unread };
    }

    @Get("notifications/unread-count")
    @Header("Cache-Control", "private, no-store")
    async unread(@Req() req: AuthRequest) {
        const count = await this.prisma.notificationRecipient.count({
            where: {
                userId: userId(req),
                readAt: null,
                notification: { revokedAt: null },
            },
        });

        return { count };
    }

    // 重要及紧急通知
    @Get("notifications/popup")
    @Header("Cache-Control", "private, no-store")
    async popup(@Req() req: AuthRequest) {
        const uid = userId(req);

        for (const level of ["URGENT", "IMPORTANT"] as const) {
            const item = await this.prisma.notificationRecipient.findFirst({
                where: {
                    userId: uid,
                    acknowledgedAt: null,
                    notification: {
                        revokedAt: null,
                        level,
                    },
                },
                include: {
                    notification: {
                        include: {
                            order: {
                                select: {
                                    verificationStatus: true,
                                },
                            },
                        },
                    },
                },
                orderBy: { createdAt: "asc" },
            });

            if (item) return { item };
        }

        return { item: null };
    }

    @Post("notifications/read-all")
    async readAll(@Req() req: AuthRequest) {
        await this.prisma.notificationRecipient.updateMany({
            where: {
                userId: userId(req),
                readAt: null,
            },
            data: { readAt: new Date() },
        });

        return { success: true };
    }

    @Post("notifications/:id/read")
    async read(
        @Req() req: AuthRequest,
        @Param("id") id: string,
    ) {
        await this.prisma.notificationRecipient.updateMany({
            where: {
                id,
                userId: userId(req),
                readAt: null,
            },
            data: { readAt: new Date() },
        });

        return { success: true };
    }

    @Post("notifications/:id/acknowledge")
    async acknowledge(
        @Req() req: AuthRequest,
        @Param("id") id: string,
    ) {
        await this.prisma.notificationRecipient.updateMany({
            where: {
                id,
                userId: userId(req),
            },
            data: {
                readAt: new Date(),
                acknowledgedAt: new Date(),
            },
        });

        return { success: true };
    }

    // 后台通知管理
    @Get("admin/notifications")
    @AccessTo(Role.ADMIN)
    async adminNotifications(
        @Query("page") rawPage?: string,
    ) {
        const page = Math.max(
            1,
            Math.min(100000, Math.floor(Number(rawPage) || 1)),
        );

        const [items, total] = await Promise.all([
            this.prisma.notification.findMany({
                skip: (page - 1) * 20,
                take: 20,
                orderBy: { createdAt: "desc" },
                select: {
                    id: true,
                    title: true,
                    content: true,
                    level: true,
                    createdAt: true,
                    revokedAt: true,
                    _count: {
                        select: { recipients: true },
                    },
                },
            }),
            this.prisma.notification.count(),
        ]);

        const result = await Promise.all(
            items.map(async item => ({
                ...item,
                readCount: await this.prisma.notificationRecipient.count({
                    where: {
                        notificationId: item.id,
                        readAt: { not: null },
                    },
                }),
            })),
        );

        return { items: result, total };
    }

    @Post("admin/notifications")
    @AccessTo(Role.ADMIN)
    async publish(
        @Req() req: AuthRequest,
        @Body() body: {
            title: string;
            content: string;
            level: "NORMAL" | "IMPORTANT" | "URGENT";
            phone?: string;
            all?: boolean;
        },
    ) {
        const title = requiredText(body.title, 200);
        const content = requiredText(body.content, 5000);

        if (!["NORMAL", "IMPORTANT", "URGENT"].includes(body.level)) {
            throw new BadRequestException("通知等级无效");
        }

        if (body.all !== true && !body.phone?.trim()) {
            throw new BadRequestException("请选择发送对象");
        }

        const users = await this.prisma.user.findMany({
            where: {
                role: "STANDARD",
                ...(body.all === true
                    ? {}
                    : { phone: body.phone!.trim() }),
            },
            select: { id: true },
        });

        if (!users.length) {
            throw new BadRequestException("未找到接收客户");
        }

        return this.prisma.$transaction(async tx => {
            const notification = await tx.notification.create({
                data: {
                    title,
                    content,
                    level: body.level,
                    createdBy: userId(req),
                },
            });

            await tx.notificationRecipient.createMany({
                data: users.map(user => ({
                    userId: user.id,
                    notificationId: notification.id,
                })),
            });

            return { success: true, count: users.length };
        });
    }

    @Post("admin/notifications/:id/revoke")
    @AccessTo(Role.ADMIN)
    async revoke(@Param("id") id: string) {
        await this.prisma.notification.updateMany({
            where: { id },
            data: { revokedAt: new Date() },
        });

        return { success: true };
    }
}
