import {
    Injectable,
    NotFoundException,
    ConflictException,
} from "@nestjs/common";

import { Prisma } from "@prisma/client";
import { PrismaService } from "@src/prisma/prisma.service";

interface AddressInput {
    receiverName: string;
    receiverPhone: string;
    receiverRegion: string;
    receiverAddress: string;
    isDefault?: boolean;
}

@Injectable()
export class AddressService {
    constructor(private readonly prisma: PrismaService) {}

    private async transaction<T>(
        callback: (tx: Prisma.TransactionClient) => Promise<T>,
    ): Promise<T> {
        for (let i = 0; i < 3; i++) {
            try {
                return await this.prisma.$transaction(callback, {
                    isolationLevel:
                        Prisma.TransactionIsolationLevel.Serializable,
                });
            } catch (error) {
                if (
                    error instanceof Prisma.PrismaClientKnownRequestError &&
                    ["P2034", "P2002"].includes(error.code)
                ) {
                    if (i < 2) continue;

                    throw new ConflictException(
                        "地址信息正在更新，请稍后重试",
                    );
                }

                throw error;
            }
        }

        throw new ConflictException("请稍后重试");
    }

    list(userId: string) {
        return this.prisma.userAddress.findMany({
            where: { userId },
            orderBy: [
                { isDefault: "desc" },
                { updatedAt: "desc" },
            ],
        });
    }

    async create(userId: string, dto: AddressInput) {
        return this.transaction(async tx => {
            const count = await tx.userAddress.count({
                where: { userId },
            });

            if (count >= 30) {
                throw new ConflictException("最多保存30个收货地址");
            }

            const existing = await tx.userAddress.findFirst({
                where: {
                    userId,
                    receiverName: dto.receiverName,
                    receiverPhone: dto.receiverPhone,
                    receiverRegion: dto.receiverRegion,
                    receiverAddress: dto.receiverAddress,
                },
            });

            const isDefault =
                count === 0 ||
                dto.isDefault === true ||
                existing?.isDefault === true;

            if (isDefault) {
                await tx.userAddress.updateMany({
                    where: { userId, isDefault: true },
                    data: { isDefault: false },
                });
            }

            if (existing) {
                return tx.userAddress.update({
                    where: { id: existing.id },
                    data: { isDefault },
                });
            }

            return tx.userAddress.create({
                data: {
                    ...dto,
                    userId,
                    isDefault,
                },
            });
        });
    }

    async update(
        userId: string,
        id: string,
        dto: AddressInput,
    ) {
        return this.transaction(async tx => {
            const address = await tx.userAddress.findFirst({
                where: { id, userId },
            });

            if (!address) {
                throw new NotFoundException("地址不存在");
            }

            const isDefault =
                address.isDefault || dto.isDefault === true;

            if (isDefault) {
                await tx.userAddress.updateMany({
                    where: { userId, isDefault: true },
                    data: { isDefault: false },
                });
            }

            return tx.userAddress.update({
                where: { id },
                data: { ...dto, isDefault },
            });
        });
    }

    async setDefault(userId: string, id: string) {
        return this.transaction(async tx => {
            const address = await tx.userAddress.findFirst({
                where: { id, userId },
            });

            if (!address) {
                throw new NotFoundException("地址不存在");
            }

            await tx.userAddress.updateMany({
                where: { userId, isDefault: true },
                data: { isDefault: false },
            });

            return tx.userAddress.update({
                where: { id },
                data: { isDefault: true },
            });
        });
    }

    async remove(userId: string, id: string) {
        return this.transaction(async tx => {
            const address = await tx.userAddress.findFirst({
                where: { id, userId },
            });

            if (!address) {
                throw new NotFoundException("地址不存在");
            }

            await tx.userAddress.delete({
                where: { id },
            });

            if (address.isDefault) {
                const next = await tx.userAddress.findFirst({
                    where: { userId },
                    orderBy: { updatedAt: "desc" },
                });

                if (next) {
                    await tx.userAddress.update({
                        where: { id: next.id },
                        data: { isDefault: true },
                    });
                }
            }

            return { success: true };
        });
    }
}
