import { createZodDto } from "nestjs-zod";
import { z } from "zod";

import { OrderStatusSchema } from "../request/query-order.request";

export const OrderItemResponseSchema = z.object({
    id: z.string(),

    orderId: z.string(),

    productId: z.string().nullable(),

    productName: z.string(),

    productImage: z.string(),

    specs: z.unknown().optional(),

    flavor: z.string().nullable(),

    unitPrice: z.string(),

    quantity: z.number(),

    subtotal: z.string(),

    createdAt: z.string(),
});

export const OrderResponseSchema = z.object({
    id: z.string(),

    orderNo: z.string(),

    userId: z.string(),

    status: OrderStatusSchema,
    afterSalePending: z.boolean().optional(),

    totalAmount: z.string(),

    discountAmount: z.string(),

    shippingFee: z.string(),

    payableAmount: z.string(),

    currency: z.string(),

    // 收货信息允许为空
    receiverName: z.string().nullable(),

    receiverPhone: z.string().nullable(),

    receiverAddress: z.string().nullable(),

    trackingNo: z.string().nullable(),

    shippingCompany: z.string().nullable(),

    dispatchWarehouse: z.string().nullable().optional(),

    dispatchSubmittedAt: z.string().nullable().optional(),

    dispatchSubmittedBy: z.string().nullable().optional(),

    remark: z.string().nullable(),

    paidAt: z.string().nullable(),

    shippedAt: z.string().nullable(),

    completedAt: z.string().nullable(),

    cancelledAt: z.string().nullable(),

    createdAt: z.string(),

    updatedAt: z.string(),

    items: z.array(OrderItemResponseSchema),
});

export const OrderListResponseSchema = z.object({
    items: z.array(OrderResponseSchema),

    total: z.number(),

    page: z.number(),

    limit: z.number(),
});

export const OrderCountResponseSchema = z.object({
    unpaid: z.number(),
    afterSale: z.number(),

    // 新增待核验订单数量
    tobeverified: z.number(),

    pending: z.number(),

    shipping: z.number(),

    completed: z.number(),

    cancelled: z.number(),
});

export class OrderResponseDto extends createZodDto(OrderResponseSchema) {}

export class OrderListResponseDto extends createZodDto(
    OrderListResponseSchema,
) {}

export class OrderCountResponseDto extends createZodDto(
    OrderCountResponseSchema,
) {}
