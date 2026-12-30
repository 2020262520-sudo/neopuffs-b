import { z } from "zod";

// 紧急停止收款
export const StopPaymentSchema = z.object({
    reason: z.string().trim().min(1).max(200),
});

// 恢复收款
export const ResumePaymentSchema = z.object({
    version: z.number().int().positive(),
});

// 支付操作日志分页
export const PaymentLogQuerySchema = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type StopPaymentDto = z.infer<typeof StopPaymentSchema>;

export type ResumePaymentDto = z.infer<typeof ResumePaymentSchema>;

export type PaymentLogQueryDto = z.infer<typeof PaymentLogQuerySchema>;
