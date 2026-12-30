import {
    Injectable,
    ConflictException,
    UnauthorizedException,
} from "@nestjs/common";

import { Prisma, Role } from "@prisma/client";

import * as bcrypt from "bcryptjs";

import { PrismaService } from "@src/prisma/prisma.service";
import { AuthService } from "@src/auth/auth.service";

import { RegisterRequestDto } from "./dto/request/register.request";
import { RegisterResponseDto } from "./dto/response/register.response";

import { LoginRequestDto } from "./dto/request/login.request";
import { LoginResponseDto } from "./dto/response/login.response";

@Injectable()
export class UserService {
    constructor(
        private readonly prisma: PrismaService,
        private readonly authService: AuthService,
    ) {}

    /**
     * 用户注册
     */
    async register(dto: RegisterRequestDto): Promise<RegisterResponseDto> {
        const { username, phone, password } = dto;

        // 1. 检查手机号是否已经注册
        const existingPhone = await this.prisma.user.findUnique({
            where: {
                phone,
            },
        });

        if (existingPhone) {
            throw new ConflictException("该手机号已被注册");
        }

        // 2. 检查用户名是否已经存在
        const existingUsername = await this.prisma.user.findUnique({
            where: {
                username,
            },
        });

        if (existingUsername) {
            throw new ConflictException("该用户名已被使用");
        }

        // 3. 加密密码
        const hashedPassword = await bcrypt.hash(password, 10);

        try {
            // 4. 创建用户
            const user = await this.prisma.user.create({
                data: {
                    username,
                    phone,
                    password: hashedPassword,
                    role: Role.STANDARD,
                },

                select: {
                    id: true,
                    username: true,
                    phone: true,
                    role: true,
                    createdAt: true,
                    updatedAt: true,
                },
            });

            // 5. 返回注册结果
            return {
                message: "注册成功",

                user: {
                    ...user,
                    createdAt: user.createdAt.toISOString(),
                    updatedAt: user.updatedAt.toISOString(),
                },
            };
        } catch (error) {
            // 防止并发注册导致唯一字段冲突
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002"
            ) {
                throw new ConflictException("手机号或用户名已被注册");
            }

            throw error;
        }
    }

    /**
     * 用户登录
     */
    async login(dto: LoginRequestDto): Promise<LoginResponseDto> {
        const { phone, password } = dto;

        // 1. 根据手机号查询用户
        const user = await this.prisma.user.findUnique({
            where: {
                phone,
            },

            select: {
                id: true,
                username: true,
                phone: true,
                password: true,
                role: true,
            },
        });

        // 2. 判断用户是否存在
        if (!user) {
            throw new UnauthorizedException("手机号或密码错误");
        }

        // 3. 验证密码
        const isValidPassword = await bcrypt.compare(password, user.password);

        if (!isValidPassword) {
            throw new UnauthorizedException("手机号或密码错误");
        }

        // 4. 构建用户信息，不包含密码
        const userInfo = {
            id: user.id,
            username: user.username,
            phone: user.phone,
            role: user.role,
        };

        // 5. 签发 JWT Token
        const tokens = await this.authService.generateTokens(userInfo);

        // 6. 返回登录结果
        return {
            ...tokens,
            user: userInfo,
        };
    }
}
