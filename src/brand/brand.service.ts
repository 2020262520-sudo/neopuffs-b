import {
    Injectable,
    BadRequestException,
    NotFoundException,
    ConflictException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "@src/prisma/prisma.service";
import {
    CreateBrandDto,
    UpdateBrandDto,
} from "./dto/brand.dto";

@Injectable()
export class BrandService {
    constructor(
        private readonly prisma: PrismaService
    ) {}

    async findAll(keyword = "", admin = false) {
        const q = keyword.trim().slice(0, 100);

        const where: Prisma.BrandWhereInput = {};

        if (!admin) {
            where.enabled = true;
        }

        if (q) {
            where.OR = [
                { name: { contains: q } },
                { nameEn: { contains: q } },
            ];
        }

        const brands = await this.prisma.brand.findMany({
            where,
            orderBy: [
                { sort: "desc" },
                { name: "asc" },
            ],
            include: {
                _count: {
                    select: { products: true },
                },
            },
        });

        return brands.map(({ _count, ...brand }) => ({
            ...brand,
            productCount: _count.products,
        }));
    }

    async findOne(id: string) {
        const brand = await this.prisma.brand.findUnique({
            where: { id },
        });

        if (!brand) {
            throw new NotFoundException("品牌不存在");
        }

        return brand;
    }

    async create(data: CreateBrandDto) {
        try {
            return await this.prisma.brand.create({
                data,
            });
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002"
            ) {
                throw new ConflictException("品牌名称已存在");
            }
            throw error;
        }
    }

    async update(id: string, data: UpdateBrandDto) {
        await this.findOne(id);

        try {
            return await this.prisma.brand.update({
                where: { id },
                data,
            });
        } catch (error) {
            if (
                error instanceof Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002"
            ) {
                throw new ConflictException("品牌名称已存在");
            }
            throw error;
        }
    }

    async remove(id: string) {
        await this.findOne(id);

        return this.prisma.$transaction(async (tx) => {
            const count = await tx.product.count({
                where: { brandId: id },
            });

            if (count > 0) {
                throw new BadRequestException(
                    "该品牌下仍有关联商品，请先转移商品或停用品牌"
                );
            }

            await tx.brand.delete({
                where: { id },
            });

            return {
                id,
                message: "品牌删除成功",
            };
        }, {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        });
    }
}
