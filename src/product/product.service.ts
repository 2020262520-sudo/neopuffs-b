import { BadRequestException, Injectable } from "@nestjs/common";
import { ProductDto } from "./dto/request/product.dto";
import { PrismaService } from "@src/prisma/prisma.service";
import { ProductResponseDto } from "./dto/response/product.response";
import { UpdateProductDto } from "./dto/request/update-product.dto";

@Injectable()
export class ProductService {
    constructor(private prisma: PrismaService) {}

    async create(data: ProductDto): Promise<ProductResponseDto> {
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
        // 👉 构建 where 条件
        const where: any = {};

        // 🔍 1. 全局搜索（q）
        if (filter?.q) {
            where.OR = [
                {
                    name: {
                        contains: filter.q,
                        mode: "insensitive",
                    },
                },
                {
                    description: {
                        contains: filter.q,
                        mode: "insensitive",
                    },
                },
            ];
        }

        // 🔍 2. 指定字段搜索（比如 title）
        if (filter?.title) {
            where.title = {
                contains: filter.title, // 模糊匹配包含 filter.title 的内容
                mode: "insensitive", // 不区分大小写
            };
        }

        // 💰 3. 价格区间
        if (filter?.minPrice || filter?.maxPrice) {
            where.price = {};
            if (filter.minPrice) where.price.gte = Number(filter.minPrice);
            if (filter.maxPrice) where.price.lte = Number(filter.maxPrice);
        }

        // 🟢 4. 状态筛选
        if (filter?.status) {
            where.status = filter.status;
        }

        // 👉 排序（兜底）
        const finalOrderBy = orderBy || { id: "asc" };

        const [data, total] = await Promise.all([
            this.prisma.product.findMany({
                skip,
                take,
                where, // ✅ 筛选
                orderBy: finalOrderBy, // ✅ 排序
            }),
            this.prisma.product.count({
                where, // ❗必须一致
            }),
        ]);

        return { data, total };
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
