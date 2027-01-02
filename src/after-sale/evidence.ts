import { BadRequestException } from "@nestjs/common";
import type { Express } from "express";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";

export const evidenceDir = join(
    process.cwd(),
    "private-uploads",
    "after-sales",
);

export interface EvidenceInput {
    filename: string;
    originalName: string;
    mimeType: string;
    size: number;
}

export async function removeEvidence(
    files: EvidenceInput[],
) {
    await Promise.allSettled(
        files.map(file =>
            unlink(join(evidenceDir, file.filename))
        )
    );
}

export async function saveEvidence(
    files: Express.Multer.File[],
): Promise<EvidenceInput[]> {
    if (!files?.length || files.length > 6) {
        throw new BadRequestException(
            "请上传至少一个照片或视频凭证"
        );
    }

    let images = 0;
    let videos = 0;

    const saved: EvidenceInput[] = [];

    await mkdir(evidenceDir, {
        recursive: true,
        mode: 0o700,
    });

    try {
        for (const file of files) {
            let buffer = file.buffer;
            let extension: string;
            let mimeType: string;

            const isVideo =
                buffer.length >= 16 &&
                buffer.subarray(4, 8).toString() === "ftyp" &&
                [
                    "isom",
                    "iso2",
                    "mp41",
                    "mp42",
                    "avc1",
                    "qt  ",
                    "M4V ",
                ].includes(
                    buffer.subarray(8, 12).toString()
                );

            if (isVideo) {
                videos++;

                if (
                    videos > 1 ||
                    file.size > 50 * 1024 * 1024
                ) {
                    throw new BadRequestException(
                        "最多上传一个50MB以内的视频"
                    );
                }

                const isMov =
                    buffer.subarray(8, 12).toString() === "qt  ";

                extension = isMov ? "mov" : "mp4";
                mimeType = isMov
                    ? "video/quicktime"
                    : "video/mp4";
            } else {
                images++;

                if (
                    images > 5 ||
                    file.size > 10 * 1024 * 1024
                ) {
                    throw new BadRequestException(
                        "最多上传5张照片，每张不超过10MB"
                    );
                }

                try {
                    const image = sharp(buffer, {
                        limitInputPixels: 25000000,
                    });

                    const meta = await image.metadata();

                    if (
                        !meta.format ||
                        !["jpeg", "png", "webp", "heif"].includes(
                            meta.format
                        ) ||
                        (meta.pages ?? 1) > 1
                    ) {
                        throw new Error("unsupported image");
                    }

                    buffer = await image
                        .rotate()
                        .resize({
                            width: 2000,
                            height: 2000,
                            fit: "inside",
                            withoutEnlargement: true,
                        })
                        .webp({ quality: 88 })
                        .toBuffer();

                    extension = "webp";
                    mimeType = "image/webp";
                } catch {
                    throw new BadRequestException(
                        "照片无法读取，请使用JPG、PNG或WEBP格式"
                    );
                }
            }

            const filename =
                `${randomUUID()}.${extension}`;

            await writeFile(
                join(evidenceDir, filename),
                buffer,
                {
                    flag: "wx",
                    mode: 0o600,
                }
            );

            saved.push({
                filename,
                originalName: file.originalname.slice(0, 200),
                mimeType,
                size: buffer.length,
            });
        }

        return saved;
    } catch (error) {
        await removeEvidence(saved);
        throw error;
    }
}
