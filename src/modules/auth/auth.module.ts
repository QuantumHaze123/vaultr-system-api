import { SessionsService } from './sessions.service';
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
    JwtModule.register({
      secret: config.jwtSecret,
      signOptions: {
        expiresIn: config.tokenSeconds,
        algorithm: 'HS256',
        audience: 'vault-r-web',
        issuer: 'vault-r-api',
      },
      verifyOptions: { algorithms: ['HS256'], audience: 'vault-r-web', issuer: 'vault-r-api' },
    }),
  ],
  controllers: [AuthController, PasskeysController],
  providers: [SessionsService, AuthService, JwtAuthGuard, PasskeysService],
  exports: [SessionsService, JwtModule, JwtAuthGuard, PasskeysService],
})
export class AuthModule {}
