import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const OrderStatusSchema = z.enum([
    "UNPAID",
    "TOBEVERIFIED",
    "PENDING",
    "SHIPPING",
    "COMPLETED",
    "CANCELLED",
]);

export const QueryOrderRequestSchema = z.object({
    status: OrderStatusSchema.optional(),

    page: z.coerce.number().int().min(1).max(100000).default(1),

    limit: z.coerce.number().int().min(1).max(100).default(10),
});

export class QueryOrderRequestDto extends createZodDto(
    QueryOrderRequestSchema,
) {}
