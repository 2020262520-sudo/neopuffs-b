import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const CreateOrderItemSchema = z.object({
    productId: z.string().uuid(),

    quantity: z.number().int().min(1).max(100),

    flavor: z.string().trim().max(100).optional(),
});

export const CreateOrderRequestSchema = z.object({
    items: z
        .array(CreateOrderItemSchema)
        .min(1, "订单至少包含一个商品")
        .max(50),

    receiverName: z.string().trim().min(1).optional(),
    receiverPhone: z.string().trim().min(1).optional(),
    receiverAddress: z.string().trim().min(1).optional(),

    remark: z.string().trim().max(500).optional(),
});

export class CreateOrderRequestDto extends createZodDto(
    CreateOrderRequestSchema,
) {}
