import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const DispatchOrderRequestSchema = z.object({
    warehouse: z.string()
        .trim()
        .min(1, "请输入代发仓库")
        .max(100, "仓库名称不能超过100个字符"),
});

export class DispatchOrderRequestDto extends createZodDto(
    DispatchOrderRequestSchema,
) {}
