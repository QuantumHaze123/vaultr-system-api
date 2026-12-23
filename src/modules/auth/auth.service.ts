import { Injectable, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { config } from '../../config/app.config';
import { UsersService } from '../users/users.service';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { AuthDto } from './dto/auth.dto';
@Injectable()
export class AuthService {
  constructor(
    private jwt: JwtService,
    private users: UsersService,
  ) {}
  async renew(user: SessionClaims) {
    // Tokens issued before renewal was introduced use their original issue time.
    const started = user.started ?? user.iat;
    const now = Math.floor(Date.now() / 1000);
    const remaining = started + config.maxSessionSeconds - now;
    if (!Number.isSafeInteger(started) || started > now || remaining <= 0) {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
    const accessToken = await this.jwt.signAsync(
      { sub: user.sub, email: user.email, started, iat: now },
      { expiresIn: Math.min(config.tokenSeconds, remaining) },
    );
    return { accessToken };
  }

  async register(b: AuthDto) {
    const email = b.email.toLowerCase().trim();
    if (await this.users.exists(email)) throw new BadRequestException('Account already exists');
    const user = await this.users.register(email, b.password);
    return { accessToken: await this.jwt.signAsync({ sub: user.id, email }) };
  }
  async login(b: AuthDto) {
    const user = await this.users.authenticate(b.email.toLowerCase().trim(), b.password);
    if (!user) throw new UnauthorizedException('Invalid credentials');
    return { accessToken: await this.jwt.signAsync({ sub: user.id, email: user.email }) };
  }
}
