import { Prisma } from "@prisma/client";
import { BadRequestException, Injectable } from "@nestjs/common";
import { ProductDto } from "./dto/request/product.dto";
import { PrismaService } from "@src/prisma/prisma.service";
import { ProductResponseDto } from "./dto/response/product.response";
import { UpdateProductDto } from "./dto/request/update-product.dto";

@Injectable()
export class ProductService {
    constructor(private prisma: PrismaService) {}

    async create(data: ProductDto): Promise<ProductResponseDto> {
        await this.validateBrand(data.brandId);
        const result = await this.prisma.product.create({
            data,
        });

        return {
            ...result,
        };
    }

    async findAll({
        skip,
        take,
        orderBy,
        filter,
    }: {
        skip: number;
        take: number;
        orderBy?: { [key: string]: "asc" | "desc" };
        filter?: any;
    }) {
        const where: Prisma.ProductWhereInput = {};
        const conditions: Prisma.ProductWhereInput[] = [];

        const keyword = typeof filter?.q === "string"
            ? filter.q.trim().slice(0, 100)
            : "";

        const title = typeof filter?.title === "string"
            ? filter.title.trim().slice(0, 100)
            : "";

        if (keyword) {
            conditions.push({
                OR: [
                    { title: { contains: keyword } },
                    { description: { contains: keyword } },
                ],
            });
        }

        if (title) {
            conditions.push({
                title: { contains: title, mode: "insensitive" },
            });
        }

        if (typeof filter?.brandId === "string"
            && filter.brandId.trim()) {
            conditions.push({
                brandId: filter.brandId.trim(),
            });
        }

        if (filter?.type && typeof filter.type === "string") {
            conditions.push({
                type: filter.type,
            });
        }

        if (filter?.state !== undefined
            || filter?.status !== undefined) {
            const state = Number(
                filter.state ?? filter.status
            );

            if (!Number.isInteger(state)) {
                throw new BadRequestException("商品状态无效");
            }

            conditions.push({ state });
        }

        if (filter?.minPrice !== undefined
            || filter?.maxPrice !== undefined) {
            const price: { gte?: number; lte?: number } = {};

            if (filter.minPrice !== undefined) {
                const value = Number(filter.minPrice);
                if (!Number.isFinite(value) || value < 0) {
                    throw new BadRequestException("最低价格无效");
                }
                price.gte = value;
            }

            if (filter.maxPrice !== undefined) {
                const value = Number(filter.maxPrice);
                if (!Number.isFinite(value) || value < 0) {
                    throw new BadRequestException("最高价格无效");
                }
                price.lte = value;
            }

            conditions.push({ price });
        }

        if (conditions.length) {
            where.AND = conditions;
        }

        const allowedSort = new Set([
            "id", "title", "price", "rating", "state", "createdAt", "updatedAt",
        ]);

        const finalOrderBy = Object.fromEntries(
            Object.entries(orderBy || {}).filter(
                ([key, value]) =>
                    allowedSort.has(key) &&
                    (value === "asc" || value === "desc")
            )
        );

        const safeSkip = Math.max(0, Math.floor(skip || 0));
        const safeTake = Math.min(
            100,
            Math.max(1, Math.floor(take || 10))
        );

        const [data, total] = await Promise.all([
            this.prisma.product.findMany({
                skip: safeSkip,
                take: safeTake,
                where,
                orderBy: Object.keys(finalOrderBy).length
                    ? [finalOrderBy, { id: "asc" }]
                    : { id: "asc" },
                include: {
                    brand: {
                        select: {
                            id: true,
                            name: true,
                            nameEn: true,
                            logoUrl: true,
                            enabled: true,
                        },
                    },
                },
            }),
            this.prisma.product.count({ where }),
        ]);

        return { data, total };
    }

    private async validateBrand(brandId?: string | null) {
        if (brandId === undefined || brandId === null) {
            return;
        }

        const brand = await this.prisma.brand.findUnique({
            where: { id: brandId },
        });

        if (!brand || !brand.enabled) {
            throw new BadRequestException(
                "所选品牌不存在或已停用"
            );
        }
    }

    async findOne(id: string) {
        const product = await this.prisma.product.findUnique({
            where: {
                id: id,
            },
        });
        console.log("🚀 ~ ProductService ~ findOne ~ product:", product);

        if (!product) {
            throw new BadRequestException("Product not found");
        }
        return product;
    }

    async update(id: string, data: UpdateProductDto) {
        await this.validateBrand(data.brandId);
        const result = await this.prisma.product.update({
            where: { id: id },
            data,
        });
        console.log("🚀 ~ ProductService ~ update ~ result:", result);
        return result;
    }
    async findState({ state }: { state: number }) {
        const products = await this.prisma.product.findMany({
            where: {
                state: Number(state),
            },
        });
        return products;
    }

    // 查找新品
    // 查找最优惠的产品
    // 价格最低
    // 价格最高
    async delete(id: string) {
        const result = await this.prisma.product.delete({
            where: { id: id },
        });
        return result;
    }
}
