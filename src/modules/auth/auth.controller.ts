import { Throttle } from '@nestjs/throttler';
import { Controller, Body, Get, Header, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthDto } from './dto/auth.dto';
import { AuthService } from './auth.service';
@Controller('auth')
export class AuthController {
  constructor(private service: AuthService) {}
  @UseGuards(JwtAuthGuard)
  @Get('registration')
  @Header('Cache-Control', 'private, no-store')
  registration(@CurrentUser() user: SessionClaims) {
    return { allowed: this.service.canRegister(user.sub) };
  }
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('register')
  register(@CurrentUser() user: SessionClaims, @Body() input: AuthDto) {
    return this.service.register(user.sub, input);
  }
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post('login')
  login(@Body() input: AuthDto) {
    return this.service.login(input);
  }
  @UseGuards(JwtAuthGuard)
  @Post('logout')
  logout(@CurrentUser() user: SessionClaims) {
    return this.service.logout(user);
  }
  @UseGuards(JwtAuthGuard)
  @Post('renew')
  renew(@CurrentUser() user: SessionClaims) {
    return this.service.renew(user);
  }
}
