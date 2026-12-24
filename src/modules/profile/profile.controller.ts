import { Body, Controller, Get, Patch, UseGuards, Header } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { UsersService } from '../users/users.service';
import { UpdateProfileDto } from '../users/update-profile.dto';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class ProfileController {
  constructor(private users: UsersService) {}
  @Get('me')
  @Header('Cache-Control', 'no-store')
  get(@CurrentUser() user: SessionClaims) {
    return this.users.profile(user.sub);
  }
  @Patch('me')
  @Header('Cache-Control', 'no-store')
  update(@CurrentUser() user: SessionClaims, @Body() input: UpdateProfileDto) {
    return this.users.updateProfile(user.sub, input);
  }
}
