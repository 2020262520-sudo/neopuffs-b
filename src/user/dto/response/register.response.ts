import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const RegisterResponseSchema = z.object({
    message: z.string(),

    user: z.object({
        id: z.string(),
        username: z.string(),
        phone: z.string(),
        role: z.enum(["STANDARD", "ADMIN"]),
        createdAt: z.string(),
        updatedAt: z.string(),
    }),
});

export class RegisterResponseDto extends createZodDto(RegisterResponseSchema) {}
