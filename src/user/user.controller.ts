import { Get, Patch, Req } from "@nestjs/common";
import { createZodDto } from "nestjs-zod";
import { z } from "zod";
import { Body, Controller, Post, HttpCode, HttpStatus } from "@nestjs/common";

import {
    ApiTags,
    ApiOperation,
    ApiBadRequestResponse,
    ApiConflictResponse,
    ApiUnauthorizedResponse,
} from "@nestjs/swagger";

import { ZodResponse, ZodValidationPipe } from "nestjs-zod";

import { IsPublic } from "@src/auth/decorators/is-public";

import { UserService } from "./user.service";

import { RegisterRequestDto } from "./dto/request/register.request";
import { RegisterResponseDto } from "./dto/response/register.response";

import { LoginRequestDto } from "./dto/request/login.request";
import { LoginResponseDto } from "./dto/response/login.response";


class UpdateUsernameDto extends createZodDto(
    z.object({
        username: z.string().trim().min(1).max(30),
    }),
) {}

class ChangePasswordDto extends createZodDto(
    z.object({
        oldPassword: z.string().min(1).max(72)
            .refine(v => Buffer.byteLength(v, "utf8") <= 72),
        newPassword: z.string().min(8).max(72)
            .refine(v => Buffer.byteLength(v, "utf8") <= 72),
    }),
) {}

@ApiTags("User")
@Controller("users")
export class UserController {
    constructor(private readonly userService: UserService) {}

    /**
     * 用户注册
     */
    @IsPublic()
    @Post("register")
    @HttpCode(HttpStatus.CREATED)
    @ApiOperation({
        summary: "用户注册",
        description: "通过用户名、手机号和密码创建账户",
    })
    @ApiBadRequestResponse({
        description: "请求参数格式错误",
    })
    @ApiConflictResponse({
        description: "手机号或用户名已经存在",
    })
    @ZodResponse({
        status: 201,
        type: RegisterResponseDto,
    })
    async register(
        @Body(new ZodValidationPipe())
        dto: RegisterRequestDto,
    ): Promise<RegisterResponseDto> {
        return this.userService.register(dto);
    }

    /**
     * 用户登录
     */
    @IsPublic()
    @Post("login")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "用户登录",
        description: "通过手机号码和密码登录",
    })
    @ApiBadRequestResponse({
        description: "请求参数格式错误",
    })
    @ApiUnauthorizedResponse({
        description: "手机号或密码错误",
    })
    @ZodResponse({
        status: 200,
        type: LoginResponseDto,
    })
    async login(
        @Body(new ZodValidationPipe())
        dto: LoginRequestDto,
    ): Promise<LoginResponseDto> {
        return this.userService.login(dto);
    }

    @Get("me")
    getProfile(@Req() req: { user: { id: string } }) {
        return this.userService.getProfile(req.user.id);
    }

    @Patch("me/username")
    updateUsername(
        @Req() req: { user: { id: string } },
        @Body(new ZodValidationPipe()) dto: UpdateUsernameDto,
    ) {
        return this.userService.updateUsername(
            req.user.id,
            dto.username,
        );
    }

    @Patch("me/password")
    changePassword(
        @Req() req: { user: { id: string } },
        @Body(new ZodValidationPipe()) dto: ChangePasswordDto,
    ) {
        return this.userService.changePassword(
            req.user.id,
            dto.oldPassword,
            dto.newPassword,
        );
    }

}
