import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const ShipOrderRequestSchema = z.object({
    shippingCompany: z.string().trim().min(1, "请输入物流公司").max(100),

    trackingNo: z.string().trim().min(1, "请输入物流单号").max(100),
});

export class ShipOrderRequestDto extends createZodDto(ShipOrderRequestSchema) {}
