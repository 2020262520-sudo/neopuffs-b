import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";

import {
    JWT_ACCESS_TOKEN_SECRET,
    JWT_REFRESH_TOKEN_SECRET,
} from "@src/configs/env-vars";

export interface AuthPayload {
    id: string;
    username: string;
    phone: string;
    role: string;
}

@Injectable()
export class AuthService {
    constructor(private readonly jwtService: JwtService) {}

    /**
     * 签发用户身份令牌
     */
    async generateTokens(payload: AuthPayload) {
        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(payload, {
                secret: JWT_ACCESS_TOKEN_SECRET,
                expiresIn: "1h",
            }),

            this.jwtService.signAsync(payload, {
                secret: JWT_REFRESH_TOKEN_SECRET,
                expiresIn: "8h",
            }),
        ]);

        return {
            access_token: accessToken,
            refresh_token: refreshToken,
            token_type: "Bearer" as const,
            expires_in: 3600,
        };
    }
}
