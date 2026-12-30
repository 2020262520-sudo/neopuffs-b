import { createZodDto } from "nestjs-zod";
import { z } from "zod";

export const LoginResponseSchema = z.object({
    access_token: z.string(),

    refresh_token: z.string(),

    token_type: z.literal("Bearer"),

    expires_in: z.number(),

    user: z.object({
        id: z.string(),
        username: z.string(),
        phone: z.string(),
        role: z.enum(["STANDARD", "ADMIN"]),
    }),
});

export class LoginResponseDto extends createZodDto(LoginResponseSchema) {}
