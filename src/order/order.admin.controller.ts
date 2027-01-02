import { queryLogistics } from "../logistics/logistics.service";
import { DispatchOrderRequestDto } from "./dto/request/dispatch-order.request";
import {
    Controller,
    Get,
    Post,
    Body,
    Query,
    Param,
    Req,
    HttpCode,
    HttpStatus,
    ParseUUIDPipe,
    UnauthorizedException,
} from "@nestjs/common";
import { AccessTo } from "@src/auth/decorators/roles";
import { Role } from "@src/enum/role";
import { ApiTags, ApiOperation, ApiBearerAuth } from "@nestjs/swagger";

import { ZodResponse, ZodValidationPipe } from "nestjs-zod";

import { OrderService } from "./order.service";

import { QueryOrderRequestDto } from "./dto/request/query-order.request";

import { ShipOrderRequestDto } from "./dto/request/ship-order.request";

import {
    OrderResponseDto,
    OrderListResponseDto,
} from "./dto/response/order.response";

interface AuthRequest {
    user?: {
        id: string;
        role: string;
    };
}

@ApiTags("Admin Order")
@ApiBearerAuth()
@AccessTo(Role.ADMIN)
@Controller("admin/orders")
export class OrderAdminController {
    constructor(private readonly orderService: OrderService) {}

    private getAdminId(req: AuthRequest): string {
        if (!req.user?.id) {
            throw new UnauthorizedException("请先登录");
        }

        return req.user.id;
    }

    // 查询全部订单
    @Get()
    @ApiOperation({
        summary: "管理员查询全部订单",
    })
    @ZodResponse({
        status: 200,
        type: OrderListResponseDto,
    })
    getOrders(
        @Req() req: AuthRequest,

        @Query(new ZodValidationPipe())
        query: QueryOrderRequestDto,
    ) {
        return this.orderService.getAdminOrders(this.getAdminId(req), query);
    }

    // 查询订单详情
    @Get(":id")
    @ApiOperation({
        summary: "管理员查询订单详情",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    getOrderDetail(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        return this.orderService.getAdminOrderDetail(this.getAdminId(req), id);
    }

    // 人工确认付款
    @Post(":id/confirm-payment")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "管理员确认订单付款",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    confirmPayment(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,
    ) {
        return this.orderService.confirmPayment(this.getAdminId(req), id);
    }

    // 订单发货
    @Post(":id/ship")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "管理员订单发货",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    shipOrder(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,

        @Body(new ZodValidationPipe())
        dto: ShipOrderRequestDto,
    ) {
        return this.orderService.shipOrder(this.getAdminId(req), id, dto);
    }

    // 提交代发仓库
    @Post(":id/dispatch")
    @HttpCode(HttpStatus.OK)
    @ApiOperation({
        summary: "管理员提交代发仓库出单",
    })
    @ZodResponse({
        status: 200,
        type: OrderResponseDto,
    })
    submitDispatch(
        @Req() req: AuthRequest,

        @Param("id", new ParseUUIDPipe())
        id: string,

        @Body(new ZodValidationPipe())
        dto: DispatchOrderRequestDto,
    ) {
        return this.orderService.submitDispatch(
            this.getAdminId(req),
            id,
            dto,
        );
    }


    @Get(":id/logistics")
    async logistics(
        @Req() req: AuthRequest,
        @Param("id", ParseUUIDPipe) id: string,
    ) {
        const order = await this.orderService.getAdminOrderDetail(
            this.getAdminId(req),
            id,
        );

        if (!order.trackingNo || !order.receiverPhone) {
            return {
                status: "empty",
                latest: null,
                queriedAt: new Date().toISOString(),
                stale: false,
            };
        }

        return queryLogistics(
            order.trackingNo,
            order.receiverPhone,
            order.shippingCompany,
        );
    }

}
