import { createZodDto } from "nestjs-zod";
import { z } from "zod";

const BrandSchema = z.object({
    name: z.string().trim().min(1).max(100),
    nameEn: z.string().trim().max(100).nullable().optional(),
    logoUrl: z.string().max(500).nullable().optional(),
    sort: z.number().int().default(0),
    enabled: z.boolean().default(true),
});

export class CreateBrandDto extends createZodDto(
    BrandSchema
) {}

export class UpdateBrandDto extends createZodDto(
    BrandSchema.partial()
) {}
