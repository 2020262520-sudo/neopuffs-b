import {
    Injectable,
    Logger,
    OnModuleInit,
    OnModuleDestroy,
} from "@nestjs/common";

import { PrismaService } from "@src/prisma/prisma.service";

@Injectable()
export class AutoReceiptService
    implements OnModuleInit, OnModuleDestroy {

    private readonly logger =
        new Logger(AutoReceiptService.name);

    private timer?: ReturnType<typeof setInterval>;
    private running = false;

    constructor(private readonly prisma: PrismaService) {}

    onModuleInit() {
        void this.run();

        this.timer = setInterval(() => {
            void this.run();
        }, 60_000);
    }

    onModuleDestroy() {
        if (this.timer) clearInterval(this.timer);
    }

    private async run() {
        if (this.running) return;

        this.running = true;

        try {
            const now = new Date();

            const cutoff = new Date(
                now.getTime() - 10 * 24 * 60 * 60 * 1000
            );

            const result = await this.prisma.order.updateMany({
                where: {
                    status: "SHIPPING",
                    shippedAt: { lte: cutoff },
                    deletedAt: null,
                    afterSalePending: false,
                },
                data: {
                    status: "COMPLETED",
                    completedAt: now,
                    autoCompleted: true,
                },
            });

            if (result.count > 0) {
                this.logger.log(
                    `自动确认收货：${result.count} 笔订单`
                );
            }
        } catch (error) {
            this.logger.error("自动确认收货任务失败", error);
        } finally {
            this.running = false;
        }
    }
}
