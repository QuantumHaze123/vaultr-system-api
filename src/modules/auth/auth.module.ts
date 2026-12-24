import { PrismaModule } from '../../database/prisma.module';
import { PasskeysController } from './passkeys.controller';
import { PasskeysService } from './passkeys.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { config } from '../../config/app.config';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
@Module({
  imports: [
    UsersModule,
    PrismaModule,
    JwtModule.register({ secret: config.jwtSecret, signOptions: { expiresIn: config.tokenSeconds } }),
  ],
  controllers: [AuthController, PasskeysController],
  providers: [AuthService, JwtAuthGuard, PasskeysService],
  exports: [JwtModule, JwtAuthGuard, PasskeysService],
})
export class AuthModule {}
