import {
    Controller,
    Get,
    Post,
    Body,
    Param,
    Delete,
    Query,
    Res,
    BadRequestException,
    Put,
} from "@nestjs/common";

import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { ProductService } from "./product.service";
import { ProductDto } from "./dto/request/product.dto";
import { IsPublic } from "@src/auth/decorators/is-public";
import { ApiTags } from "@nestjs/swagger";
import { ZodResponse } from "nestjs-zod";
import { Response } from "express";
import { CreateProductDto } from "./dto/request/search-product.dto";
import { UpdateProductDto } from "./dto/request/update-product.dto";

@ApiTags("product")
@Controller("product")
export class ProductController {
    constructor(private readonly productService: ProductService) {}

    // 新增商品：仅管理员
    @Post()
    @AccessTo(Role.ADMIN)
    @ZodResponse({ status: 200, type: ProductDto })
    create(@Body() createProductDto: ProductDto) {
        return this.productService.create(createProductDto);
    }

    // 商品列表：公开访问
    @Get()
    @IsPublic()
    async findAll(@Query() query: CreateProductDto, @Res() res: Response) {
        const [start, end] = query.range;
        const [field, order] = query.sort;

        const skip = start;
        const take = end - start + 1;

        const { data, total } = await this.productService.findAll({
            skip,
            take,
            orderBy: {
                [field]: order.toLowerCase() as "asc" | "desc",
            },
            filter: query.filter,
        });

        res.setHeader("Content-Range", `products ${start}-${end}/${total}`);

        res.setHeader("Access-Control-Expose-Headers", "Content-Range");

        return res.json(data);
    }

    // 商品详情：公开访问

    // 商城商品目录：模糊搜索 + 品牌筛选 + 分页
    @Get("catalog")
    @IsPublic()
    async catalog(
        @Query("page") rawPage?: string,
        @Query("limit") rawLimit?: string,
        @Query("keyword") rawKeyword?: string,
        @Query("brandId") brandId?: string,
        @Query("state") state?: string,
    ) {
        const page = Number(rawPage ?? 1);
        const limit = Number(rawLimit ?? 12);

        if (
            !Number.isSafeInteger(page) ||
            page < 1 ||
            page > 100000 ||
            !Number.isInteger(limit) ||
            limit < 1 ||
            limit > 48
        ) {
            throw new BadRequestException("分页参数无效");
        }

        const keyword = (rawKeyword || "").trim();

        const filter: Record<string, unknown> = {};

        if (Array.from(keyword).length >= 2) {
            filter.title = keyword.slice(0, 100);
        }

        if (brandId?.trim()) {
            filter.brandId = brandId.trim();
        }

        if (state !== undefined && state !== "") {
            filter.state = state;
        }

        const { data, total } =
            await this.productService.findAll({
                skip: (page - 1) * limit,
                take: limit,
                orderBy: { createdAt: "desc" },
                filter,
            });

        return {
            items: data,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }

    @Get(":id")
    @IsPublic()
    async findOne(@Param("id") id: string) {
        const product = await this.productService.findOne(id);

        if (!product) {
            throw new BadRequestException("Product not found");
        }

        return product;
    }

    // 修改商品：仅管理员
    @Put(":id")
    @AccessTo(Role.ADMIN)
    async update(
        @Param("id") id: string,
        @Body() updateProductDto: UpdateProductDto,
    ) {
        const updatedProduct = await this.productService.update(
            id,
            updateProductDto,
        );

        return {
            data: {
                ...updatedProduct,
            },
        };
    }

    // 根据 state 查询商品：公开访问
    @Post("state")
    @IsPublic()
    async findState(@Body() body: { state: number }) {
        return this.productService.findState(body);
    }

    // 删除商品：仅管理员
    @Delete(":id")
    @AccessTo(Role.ADMIN)
    async delete(@Param("id") id: string) {
        await this.productService.delete(id);

        return {
            message: "Product deleted successfully",
        };
    }
}
