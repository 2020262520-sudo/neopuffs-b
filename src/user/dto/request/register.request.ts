import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const RegisterRequestSchema = z.object({
    username: z
        .string()
        .trim()
        .min(1, "用户名不能为空")
        .max(30, "用户名不能超过30个字符")
        .describe("用户名"),

    phone: z
        .string()
        .regex(/^\+861[3-9]\d{9}$/, "请输入有效的+86中国大陆手机号码")
        .describe("手机号码"),

    password: z
        .string()
        .min(8, "密码不能少于8位")
        .max(72, "密码长度超出限制")
        .refine(
            (value) => Buffer.byteLength(value, "utf8") <= 72,
            "密码不能超过72字节",
        )
        .describe("用户密码"),
});

export class RegisterRequestDto extends createZodDto(RegisterRequestSchema) {}
