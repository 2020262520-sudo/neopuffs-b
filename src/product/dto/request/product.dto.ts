import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const CreateProductSchema = z.object({
    brandId: z.uuid().nullable().optional(),
    title: z.string().min(2).max(255),
    description: z.string().min(2).max(255).default("未填写描述"),
    type: z.string().min(2).max(255).default("未填写类型"),
    srcUrl: z.string().min(2).max(255).default("未填写图片"),
    videoUrl: z.string().min(2).max(255).default("未填写视频"),
    gallery: z.array(z.string()).min(2).max(255).default([]),
    price: z.number().min(0).default(0),
    rating: z.number().min(0).default(0),
    state: z.number().min(0).default(0),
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
    discount: z.json({}).optional().nullable(),
});

export class ProductDto extends createZodDto(CreateProductSchema) {}
