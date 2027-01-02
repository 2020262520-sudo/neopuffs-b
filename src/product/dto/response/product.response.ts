import { Role } from "@prisma/client";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";

// 定义一个 discount 对象的 schema，包含 amount 和 percentage
export const ProductResponseSchema = z.object({
    brandId: z.uuid().nullable().optional(),
    id: z.uuid().describe("Product ID"),
    title: z.string().describe("Title"),
    description: z.string().describe("Description"),
    type: z.string().describe("Type"),
    srcUrl: z.string().describe("Src URL"),
    videoUrl: z.string().describe("Video URL"),
    gallery: z.array(z.string()).describe("Gallery"),
    price: z.number().describe("Price"),
    discount: z.json({}).optional(), // 可选字段，允许为空
    rating: z.number().describe("Rating"),
});

export class ProductResponseDto extends createZodDto(ProductResponseSchema) {}
