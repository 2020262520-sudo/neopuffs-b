import {
    Injectable,
    BadRequestException,
    ConflictException,
    ServiceUnavailableException,
    ForbiddenException,
} from "@nestjs/common";

import { Prisma, PaymentConfig } from "@prisma/client";
import { PrismaService } from "@src/prisma/prisma.service";

import { mkdir, writeFile, readFile, realpath, stat } from "node:fs/promises";

import { join, sep } from "node:path";
import { randomUUID } from "node:crypto";

import sharp from "sharp";

import type { PaymentLogQueryDto } from "./dto/payment.dto";

const CONFIG_ID = "default";

const MAX_FILE_SIZE = 2 * 1024 * 1024;

const DEFAULT_REASON = "支付服务暂时关闭，请稍后再试";

type PaymentAction = "UPDATE_QRCODE" | "STOP_PAYMENT" | "RESUME_PAYMENT";

@Injectable()
export class PaymentService {
    private readonly uploadDir = join(
        process.cwd(),
        "private-uploads",
        "payment",
    );

    constructor(private readonly prisma: PrismaService) {}

    // ======================================
    // 初始化并获取全局支付配置
    // ======================================

    private async getConfig() {
        return this.prisma.paymentConfig.upsert({
            where: {
                id: CONFIG_ID,
            },
            update: {},
            create: {
                id: CONFIG_ID,
                enabled: false,
                paymentMethod: "WECHAT",
                suspendReason: DEFAULT_REASON,
            },
        });
    }

    // ======================================
    // 校验管理员
    // ======================================

    private async getOperator(operatorId: string) {
        const operator = await this.prisma.user.findUnique({
            where: {
                id: operatorId,
            },
            select: {
                id: true,
                username: true,
                role: true,
            },
        });

        if (!operator || operator.role !== "ADMIN") {
            throw new ForbiddenException("没有支付管理权限");
        }

        return operator;
    }

    // ======================================
    // 配置快照，用于操作审计
    // ======================================

    private snapshot(config: PaymentConfig): Prisma.InputJsonObject {
        return {
            enabled: config.enabled,
            paymentMethod: config.paymentMethod,
            qrcodePath: config.qrcodePath,
            suspendReason: config.suspendReason,
            version: config.version,
            updatedBy: config.updatedBy,
            updatedAt: config.updatedAt.toISOString(),
        };
    }

    // ======================================
    // 原子更新配置及写入日志
    // ======================================

    private async updateConfig(
        operatorId: string,
        action: PaymentAction,
        before: PaymentConfig,
        data: Prisma.PaymentConfigUpdateManyMutationInput,
        reason?: string,
    ) {
        const operator = await this.getOperator(operatorId);

        return this.prisma.$transaction(async (tx) => {
            const result = await tx.paymentConfig.updateMany({
                where: {
                    id: CONFIG_ID,
                    version: before.version,
                },
                data: {
                    ...data,
                    version: {
                        increment: 1,
                    },
                    updatedBy: operator.id,
                },
            });

            if (result.count !== 1) {
                throw new ConflictException("支付配置已发生变化，请刷新后重试");
            }

            const after = await tx.paymentConfig.findUniqueOrThrow({
                where: {
                    id: CONFIG_ID,
                },
            });

            await tx.paymentOperationLog.create({
                data: {
                    action,
                    operatorId: operator.id,
                    operatorName: operator.username,
                    reason: reason ?? null,
                    beforeData: this.snapshot(before),
                    afterData: this.snapshot(after),
                },
            });

            return after;
        });
    }

    // ======================================
    // 安全读取私有二维码
    // ======================================

    private async readQrcode(qrcodePath: string | null): Promise<string> {
        if (!qrcodePath) {
            throw new ServiceUnavailableException({
                code: "PAYMENT_QRCODE_UNAVAILABLE",
                message: "暂未配置收款二维码",
            });
        }

        const match =
            /^payment\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png)$/i.exec(
                qrcodePath,
            );

        if (!match) {
            throw new ServiceUnavailableException({
                code: "PAYMENT_QRCODE_UNAVAILABLE",
                message: "收款二维码配置异常",
            });
        }

        try {
            const dir = await realpath(this.uploadDir);

            const file = await realpath(join(dir, match[1]));

            if (!file.startsWith(dir + sep)) {
                throw new Error("Invalid file path");
            }

            const info = await stat(file);

            if (
                !info.isFile() ||
                info.size === 0 ||
                info.size > MAX_FILE_SIZE
            ) {
                throw new Error("Invalid file");
            }

            const buffer = await readFile(file);

            if (buffer.length === 0 || buffer.length > MAX_FILE_SIZE) {
                throw new Error("Invalid file size");
            }

            return `data:image/png;base64,${buffer.toString("base64")}`;
        } catch {
            throw new ServiceUnavailableException({
                code: "PAYMENT_QRCODE_UNAVAILABLE",
                message: "收款二维码暂不可用，请联系客服",
            });
        }
    }

    // ======================================
    // 管理端配置返回格式
    // ======================================

    private async toAdminConfig(config: PaymentConfig) {
        let qrcode: string | null = null;

        if (config.qrcodePath) {
            try {
                qrcode = await this.readQrcode(config.qrcodePath);
            } catch {
                qrcode = null;
            }
        }

        return {
            id: config.id,
            enabled: config.enabled,
            paymentMethod: config.paymentMethod,
            hasQrcode: Boolean(qrcode),
            qrcode,
            suspendReason: config.suspendReason,
            version: config.version,
            updatedBy: config.updatedBy,
            updatedAt: config.updatedAt,
            createdAt: config.createdAt,
        };
    }

    // ======================================
    // 管理端获取支付配置
    // ======================================

    async getAdminConfig() {
        const config = await this.getConfig();

        return this.toAdminConfig(config);
    }

    // ======================================
    // 商城获取支付状态
    // ======================================

    async getPaymentStatus() {
        const config = await this.getConfig();

        const enabled = config.enabled && Boolean(config.qrcodePath);

        return {
            enabled,
            paymentMethod: config.paymentMethod,
            suspendReason: enabled
                ? null
                : config.suspendReason || DEFAULT_REASON,
            version: config.version,
            updatedAt: config.updatedAt,
        };
    }

    // ======================================
    // 上传或更换收款二维码
    // 更换后自动保持停止收款状态
    // ======================================

    async uploadQrcode(operatorId: string, file: Express.Multer.File) {
        await this.getOperator(operatorId);

        if (!file?.buffer?.length) {
            throw new BadRequestException("请选择收款二维码图片");
        }

        if (file.buffer.length > MAX_FILE_SIZE) {
            throw new BadRequestException("二维码图片不能超过 2MB");
        }

        const before = await this.getConfig();

        if (before.enabled) {
            throw new ConflictException("请先停止收款，再更换二维码");
        }

        let buffer: Buffer;

        try {
            const image = sharp(file.buffer, {
                limitInputPixels: 16_000_000,
                failOn: "warning",
            });

            const metadata = await image.metadata();

            if (
                !metadata.format ||
                !["png", "jpeg", "webp"].includes(metadata.format)
            ) {
                throw new Error("Unsupported image format");
            }

            if (
                !metadata.width ||
                !metadata.height ||
                metadata.width < 100 ||
                metadata.height < 100 ||
                (metadata.pages ?? 1) !== 1
            ) {
                throw new Error("Invalid image dimensions");
            }

            buffer = await image.rotate().png().toBuffer();
        } catch {
            throw new BadRequestException(
                "请上传有效的 PNG、JPG 或 WEBP 二维码图片",
            );
        }

        if (buffer.length > MAX_FILE_SIZE) {
            throw new BadRequestException("处理后的二维码图片不能超过 2MB");
        }

        await mkdir(this.uploadDir, {
            recursive: true,
            mode: 0o700,
        });

        const filename = `${randomUUID()}.png`;

        const filePath = join(this.uploadDir, filename);

        await writeFile(filePath, buffer, {
            flag: "wx",
            mode: 0o600,
        });

        // 不覆盖旧文件，保留二维码变更记录。
        // 如果数据库更新失败，未引用文件由后续清理任务处理。
        const after = await this.updateConfig(
            operatorId,
            "UPDATE_QRCODE",
            before,
            {
                qrcodePath: `payment/${filename}`,
                enabled: false,
                suspendReason: "收款二维码已更新，等待管理员确认",
            },
            "更换微信收款二维码",
        );

        return this.toAdminConfig(after);
    }

    // ======================================
    // 紧急停止收款
    // ======================================

    async stopPayment(operatorId: string, reason: string) {
        // 紧急停止优先：
        // 如果遇到并发修改，重新读取配置并重试。
        for (let attempt = 0; attempt < 5; attempt++) {
            const before = await this.getConfig();

            try {
                const after = await this.updateConfig(
                    operatorId,
                    "STOP_PAYMENT",
                    before,
                    {
                        enabled: false,
                        suspendReason: reason,
                    },
                    reason,
                );

                return this.toAdminConfig(after);
            } catch (error) {
                if (!(error instanceof ConflictException) || attempt === 4) {
                    throw error;
                }
            }
        }

        throw new ConflictException("停止收款失败，请立即重试");
    }

    // ======================================
    // 恢复收款
    // ======================================

    async resumePayment(operatorId: string, version: number) {
        const before = await this.getConfig();

        if (before.version !== version) {
            throw new ConflictException("支付配置已发生变化，请刷新后重新确认");
        }

        // 恢复前必须确认二维码文件存在
        await this.readQrcode(before.qrcodePath);

        const after = await this.updateConfig(
            operatorId,
            "RESUME_PAYMENT",
            before,
            {
                enabled: true,
                suspendReason: null,
            },
            "管理员确认恢复收款",
        );

        return this.toAdminConfig(after);
    }

    // ======================================
    // 商城获取有效收款二维码
    // ======================================

    async getActiveQrcode() {
        const config = await this.getConfig();

        if (!config.enabled) {
            throw new ServiceUnavailableException({
                code: "PAYMENT_DISABLED",
                message: config.suspendReason || DEFAULT_REASON,
            });
        }

        const qrcode = await this.readQrcode(config.qrcodePath);

        // 文件读取期间可能发生紧急停止或二维码变更。
        // 返回前再次检查数据库。
        const latest = await this.prisma.paymentConfig.findUnique({
            where: {
                id: CONFIG_ID,
            },
        });

        if (!latest?.enabled) {
            throw new ServiceUnavailableException({
                code: "PAYMENT_DISABLED",
                message: latest?.suspendReason || DEFAULT_REASON,
            });
        }

        if (latest.version !== config.version) {
            throw new ServiceUnavailableException({
                code: "PAYMENT_CONFIG_CHANGED",
                message: "支付配置已更新，请重新获取二维码",
            });
        }

        return {
            paymentMethod: config.paymentMethod,
            version: config.version,
            qrcode,
        };
    }

    // ======================================
    // 支付操作日志
    // ======================================

    async getLogs(query: PaymentLogQueryDto) {
        const { page, limit } = query;

        const [items, total] = await this.prisma.$transaction([
            this.prisma.paymentOperationLog.findMany({
                skip: (page - 1) * limit,
                take: limit,
                orderBy: [
                    {
                        createdAt: "desc",
                    },
                    {
                        id: "desc",
                    },
                ],
            }),

            this.prisma.paymentOperationLog.count(),
        ]);

        return {
            items,
            total,
            page,
            limit,
        };
    }
}
