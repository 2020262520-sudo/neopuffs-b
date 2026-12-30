import {
    ExecutionContext,
    Injectable,
    ForbiddenException,
    UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { IS_PUBLIC } from "../decorators/is-public";
import { ROLE } from "../decorators/roles";
import { Role } from "@src/enum/role";
import { PrismaService } from "@src/prisma/prisma.service";

@Injectable()
export class AccessTokenGuard extends AuthGuard("token-strategy") {
    constructor(
        private readonly reflector: Reflector,
        private readonly prisma: PrismaService,
    ) {
        super();
    }

    async canActivate(context: ExecutionContext): Promise<boolean> {
        const requiredRoles = this.reflector.getAllAndOverride<Role[]>(ROLE, [
            context.getHandler(), context.getClass(),
        ]);
        const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
            context.getHandler(), context.getClass(),
        ]);
        // 若同时有角色限制，不允许 IsPublic 绕过身份认证
        if (isPublic && !requiredRoles?.length) return true;
        if (!(await super.canActivate(context))) return false;

        if (!requiredRoles?.length) return true;

        const { user } = context.switchToHttp().getRequest();
        if (!user?.id) throw new UnauthorizedException("请先登录");

        // 对管理员操作，每次检查数据库角色而非仅信任可能过时的 JWT
        const current = await this.prisma.user.findUnique({
            where: { id: user.id },
            select: { role: true },
        });
        if (!current || !requiredRoles.includes(current.role as Role)) {
            throw new ForbiddenException("没有管理员操作权限");
        }
        return true;
    }
}
