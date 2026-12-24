import { Throttle } from '@nestjs/throttler';
import { Body, Controller, Get, Post, UseGuards, Header } from '@nestjs/common';
import { IsString, IsObject, IsUUID, MaxLength, Matches, MinLength } from 'class-validator';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PasskeysService } from './passkeys.service';

class PasswordDto {
  @IsString() @MinLength(1) password!: string;
}
class RemoveDto extends PasswordDto {
  @IsString() @MinLength(1) @MaxLength(2048) id!: string;
}
class AssertionDto {
  @IsUUID() ticket!: string;
  @IsObject() response!: AuthenticationResponseJSON;
}
class RegistrationDto {
  @IsUUID() ticket!: string;
  @IsObject() response!: RegistrationResponseJSON;
  @IsString() @Matches(/\S/) @MaxLength(60) name!: string;
}
@Controller('auth/passkeys')
export class PasskeysController {
  constructor(private keys: PasskeysService) {}
  @Post('login/options') options() {
    return this.keys.options();
  }
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('login')
  login(@Body() b: AssertionDto) {
    return this.keys.login(b.ticket, b.response);
  }
  @UseGuards(JwtAuthGuard)
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() u: SessionClaims) {
    return this.keys.list(u.sub);
  }
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('register/options')
  enroll(@CurrentUser() u: SessionClaims, @Body() b: PasswordDto) {
    return this.keys.enroll(u.sub, b.password);
  }
  @UseGuards(JwtAuthGuard)
  @Post('register')
  register(@CurrentUser() u: SessionClaims, @Body() b: RegistrationDto) {
    return this.keys.register(u.sub, b.ticket, b.name, b.response);
  }
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('remove')
  remove(@CurrentUser() u: SessionClaims, @Body() b: RemoveDto) {
    return this.keys.remove(u.sub, b.id, b.password);
  }
}
