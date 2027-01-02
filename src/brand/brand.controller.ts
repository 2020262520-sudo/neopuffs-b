import {
    Controller,
    Get,
    Post,
    Put,
    Delete,
    Query,
    Param,
    Body,
    ParseUUIDPipe,
} from "@nestjs/common";

import { ApiTags } from "@nestjs/swagger";
import { AccessTo } from "@src/auth/decorators/roles";
import { IsPublic } from "@src/auth/decorators/is-public";
import { Role } from "@src/enum/role";

import { BrandService } from "./brand.service";
import {
    CreateBrandDto,
    UpdateBrandDto,
} from "./dto/brand.dto";

@ApiTags("brand")
@Controller("brand")
export class BrandController {
    constructor(
        private readonly brandService: BrandService
    ) {}

    @Get()
    @IsPublic()
    findAll(@Query("keyword") keyword?: string) {
        return this.brandService.findAll(
            keyword || "",
            false
        );
    }

    @Get("admin")
    @AccessTo(Role.ADMIN)
    findAdmin(@Query("keyword") keyword?: string) {
        return this.brandService.findAll(
            keyword || "",
            true
        );
    }

    @Get("admin/:id")
    @AccessTo(Role.ADMIN)
    findOne(@Param("id", ParseUUIDPipe) id: string) {
        return this.brandService.findOne(id);
    }

    @Post()
    @AccessTo(Role.ADMIN)
    create(@Body() dto: CreateBrandDto) {
        return this.brandService.create(dto);
    }

    @Put(":id")
    @AccessTo(Role.ADMIN)
    update(
        @Param("id", ParseUUIDPipe) id: string,
        @Body() dto: UpdateBrandDto
    ) {
        return this.brandService.update(id, dto);
    }

    @Delete(":id")
    @AccessTo(Role.ADMIN)
    remove(@Param("id", ParseUUIDPipe) id: string) {
        return this.brandService.remove(id);
    }
}
