import { Controller, Body, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthDto } from './dto/auth.dto';
import { AuthService } from './auth.service';
@Controller('auth')
export class AuthController {
  constructor(private service: AuthService) {}
  @Post('register') register(@Body() input: AuthDto) {
    return this.service.register(input);
  }
  @Post('login') login(@Body() input: AuthDto) {
    return this.service.login(input);
  }
  @UseGuards(JwtAuthGuard)
  @Post('renew')
  renew(@CurrentUser() user: SessionClaims) {
    return this.service.renew(user);
  }
}
