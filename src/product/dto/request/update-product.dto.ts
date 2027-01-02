// src/product/dto/update-product.dto.ts
import { z } from "zod";
import { createZodDto } from "nestjs-zod";

const UpdateProductSchema = z.object({
    brandId: z.uuid().nullable().optional(),
    title: z.string().min(2).max(255).optional(), // 使 title 可选
    description: z.string().min(2).max(255).default("未填写描述").optional(),
    type: z.string().min(2).max(255).default("未填写类型").optional(),
    srcUrl: z.string().min(2).max(255).default("未填写图片").optional(),
    videoUrl: z.string().min(2).max(255).default("未填写视频").optional(),
    gallery: z.array(z.string()).max(255).default([]).optional(),
    price: z.number().min(0).default(0).optional(),
    discount: z.json({}).optional().nullable(),
    rating: z.number().min(0).default(0).optional(),
    state: z.number().min(0).default(0).optional(),
    specs: z
        .array(
            z.object({
                label: z.string().min(1).max(255), // label 字段为字符串类型，长度限制为 1 到 255 字符
                value: z.string().min(1).max(255), // value 字段为字符串类型，长度限制为 1 到 255 字符
            }),
        )
        .default([])
        .optional(),
    flavor: z
        .array(
            z.object({
                name: z.string().min(1).max(255), // label 字段为字符串类型，长度限制为 1 到 255 字符
                value: z.string().min(1).max(255), // value 字段为字符串类型，长度限制为 1 到 255 字符
            }),
        )
        .default([])
        .optional(),
});

export class UpdateProductDto extends createZodDto(UpdateProductSchema) {}
