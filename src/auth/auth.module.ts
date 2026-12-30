import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";

import { AuthService } from "./auth.service";
import { AccessTokenStrategy } from "./strategies/access-token.strategy";

@Global()
@Module({
    imports: [JwtModule.register({})],

    providers: [AuthService, AccessTokenStrategy],

    exports: [AuthService, JwtModule],
})
export class AuthModule {}
