import {
    Body,
    Controller,
    Delete,
    Get,
    Param,
    Patch,
    Post,
    Req,
    ParseUUIDPipe,
} from "@nestjs/common";

import { createZodDto, ZodValidationPipe } from "nestjs-zod";
import { z } from "zod";

import { AddressService } from "./address.service";

class AddressDto extends createZodDto(
    z.object({
        receiverName: z.string().trim().min(1).max(50),
        receiverPhone: z.string().trim().regex(
            /^1[3-9]\d{9}$/,
            "请输入正确的手机号码",
        ),
        receiverRegion: z.string().trim().min(1).max(100),
        receiverAddress: z.string().trim().min(5).max(200),
        isDefault: z.boolean().optional(),
    }),
) {}

type AuthRequest = {
    user: { id: string };
};

@Controller("users/addresses")
export class AddressController {
    constructor(private readonly service: AddressService) {}

    @Get()
    list(@Req() req: AuthRequest) {
        return this.service.list(req.user.id);
    }

    @Post()
    create(
        @Req() req: AuthRequest,
        @Body(new ZodValidationPipe()) dto: AddressDto,
    ) {
        return this.service.create(req.user.id, dto);
    }

    @Patch(":id")
    update(
        @Req() req: AuthRequest,
        @Param("id", new ParseUUIDPipe()) id: string,
        @Body(new ZodValidationPipe()) dto: AddressDto,
    ) {
        return this.service.update(req.user.id, id, dto);
    }

    @Patch(":id/default")
    setDefault(
        @Req() req: AuthRequest,
        @Param("id", new ParseUUIDPipe()) id: string,
    ) {
        return this.service.setDefault(req.user.id, id);
    }

    @Delete(":id")
    remove(
        @Req() req: AuthRequest,
        @Param("id", new ParseUUIDPipe()) id: string,
    ) {
        return this.service.remove(req.user.id, id);
    }
}
