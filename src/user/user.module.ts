import { AddressController } from "./address.controller";
import { AddressService } from "./address.service";
import { Module } from "@nestjs/common";

import { PrismaModule } from "@src/prisma/prisma.module";
import { AuthModule } from "@src/auth/auth.module";

import { UserController } from "./user.controller";
import { UserService } from "./user.service";

@Module({
    imports: [PrismaModule, AuthModule],

    controllers: [UserController, AddressController],

    providers: [UserService, AddressService],

    exports: [UserService],
})
export class UserModule {}
