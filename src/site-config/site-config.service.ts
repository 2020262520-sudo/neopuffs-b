import {
    Injectable,
    BadRequestException,
    NotFoundException,
    ForbiddenException,
} from "@nestjs/common";

import { PrismaService } from "@src/prisma/prisma.service";
import { ASSETS } from "./site-config.constants";
import { randomUUID } from "crypto";
import { mkdir, writeFile, readFile } from "fs/promises";
import { join } from "path";
import sharp from "sharp";

@Injectable()
export class SiteConfigService {
    constructor(private readonly prisma: PrismaService) {}

    private readonly directory = join(
        process.cwd(),
        "private-uploads",
        "site-assets",
    );

    private async assertAdmin(id: string) {
        const user = await this.prisma.user.findUnique({
            where: { id },
            select: { role: true },
        });

        if (user?.role !== "ADMIN") {
            throw new ForbiddenException("没有网站装修权限");
        }
    }

    private rule(key: string) {
        if (!Object.prototype.hasOwnProperty.call(ASSETS, key)) {
            throw new BadRequestException("不支持的素材类型");
        }

        return ASSETS[key];
    }

    async getConfig() {
        const [config, assets] = await Promise.all([
            this.prisma.siteConfig.upsert({
                where: { id: "default" },
                update: {},
                create: { id: "default" },
            }),
            this.prisma.siteAsset.findMany(),
        ]);

        return {
            ...config,
            assets: Object.fromEntries(
                assets.map(asset => [
                    asset.key,
                    `/api/site-config/assets/${asset.filename}`,
                ]),
            ),
        };
    }

    async getAdminConfig(operatorId: string) {
        await this.assertAdmin(operatorId);

        return {
            ...(await this.getConfig()),
            rules: ASSETS,
            details: await this.prisma.siteAsset.findMany(),
        };
    }

    async update(
        operatorId: string,
        data: {
            siteName: string;
            noticeEnabled: boolean;
            noticeText: string;
            themeMode?: string;
            themePrimary?: string;
            themeAccent?: string;
            themeBackground?: string;
            themeCard?: string;
            navBackground?: string;
            navActive?: string;
            navText?: string;
            navActiveText?: string;
            navIconSize?: number;
            festivalEnabled?: boolean;
            festivalWidth?: number;
            festivalTop?: number;
            festivalOpacity?: number;
            festivalScope?: string;
            festivalTitle?: string;
            festivalSubtitle?: string;

        },
    ) {
        await this.assertAdmin(operatorId);

        await this.prisma.$transaction([
            this.prisma.siteConfig.upsert({
                where: { id: "default" },
                update: data,
                create: { id: "default", ...data },
            }),
            this.prisma.siteConfigLog.create({
                data: {
                    operatorId,
                    action: "UPDATE_CONFIG",
                    target: "siteConfig",
                },
            }),
        ]);

        return this.getConfig();
    }

    async upload(
        operatorId: string,
        key: string,
        file: Express.Multer.File,
    ) {
        await this.assertAdmin(operatorId);

        const rule = this.rule(key);

        if (!file?.buffer?.length) {
            throw new BadRequestException("请选择图片");
        }

        if (file.buffer.length > rule.maxKB * 1024) {
            throw new BadRequestException(
                `图片不能超过 ${rule.maxKB} KB`,
            );
        }

        let buffer: Buffer;
        let width: number;
        let height: number;
        let extension: string;
        let mimeType: string;

        try {
            const image = sharp(file.buffer, {
                limitInputPixels: 16000000,
                animated: Boolean(rule.animated),
            });

            const meta = await image.metadata();

            if (
                !meta.width ||
                !meta.height ||
                !["jpeg", "png", "webp", "gif"].includes(
                    meta.format || "",
                )
            ) {
                throw new Error("不支持的图片格式");
            }

            if (meta.format === "gif" && rule.animated) {
                if ((meta.pages || 1) > 100) {
                    throw new Error("GIF动画不能超过100帧");
                }

                buffer = file.buffer;
                width = meta.width;
                height = meta.pageHeight || meta.height;
                extension = "gif";
                mimeType = "image/gif";
            } else {
                if ((meta.pages || 1) > 1) {
                    throw new Error("该位置不支持动态图");
                }

                const output = await image
                    .rotate()
                    .webp({ quality: 90 })
                    .toBuffer({ resolveWithObject: true });

                buffer = output.data;
                width = output.info.width;
                height = output.info.height;
                extension = "webp";
                mimeType = "image/webp";
            }

            if (
                width < 16 ||
                height < 16 ||
                width > 4096 ||
                height > 4096
            ) {
                throw new Error("图片宽高必须在16至4096像素之间");
            }

            if (buffer.length > rule.maxKB * 1024) {
                throw new Error("处理后的图片超过大小限制");
            }
        } catch (error) {
            throw new BadRequestException(
                error instanceof Error
                    ? error.message
                    : "图片无法识别",
            );
        }

        const filename = `${randomUUID()}.${extension}`;

        await mkdir(this.directory, {
            recursive: true,
            mode: 0o700,
        });

        await writeFile(
            join(this.directory, filename),
            buffer,
            { flag: "wx", mode: 0o600 },
        );

        const data = {
            filename,
            width,
            height,
            size: buffer.length,
            mimeType,
        };

        await this.prisma.$transaction([
            this.prisma.siteAsset.upsert({
                where: { key },
                update: data,
                create: { key, ...data },
            }),
            this.prisma.siteConfigLog.create({
                data: {
                    operatorId,
                    action: "UPLOAD_ASSET",
                    target: key,
                },
            }),
        ]);

        return this.getConfig();
    }

    async reset(operatorId: string, key: string) {
        await this.assertAdmin(operatorId);
        this.rule(key);

        await this.prisma.$transaction([
            this.prisma.siteAsset.deleteMany({
                where: { key },
            }),
            this.prisma.siteConfigLog.create({
                data: {
                    operatorId,
                    action: "RESET_ASSET",
                    target: key,
                },
            }),
        ]);

        return this.getConfig();
    }

    async readAsset(filename: string) {
        if (!/^[0-9a-f-]{36}\.(webp|gif)$/.test(filename)) {
            throw new NotFoundException();
        }

        try {
            return {
                buffer: await readFile(
                    join(this.directory, filename),
                ),
                mimeType: filename.endsWith(".gif")
                    ? "image/gif"
                    : "image/webp",
            };
        } catch {
            throw new NotFoundException("图片不存在");
        }
    }

    async logs(operatorId: string) {
        await this.assertAdmin(operatorId);

        return this.prisma.siteConfigLog.findMany({
            take: 100,
            orderBy: { createdAt: "desc" },
        });
    }
}
