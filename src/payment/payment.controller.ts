import { Controller, Get, Header } from "@nestjs/common";

import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";

import { PaymentService } from "./payment.service";

@ApiTags("Payment")
@ApiBearerAuth()
@Controller("payment")
export class PaymentController {
    constructor(private readonly paymentService: PaymentService) {}

    @Get("status")
    @Header("Cache-Control", "private, no-store")
    @ApiOperation({
        summary: "获取商城当前支付状态",
    })
    getPaymentStatus() {
        return this.paymentService.getPaymentStatus();
    }
}
