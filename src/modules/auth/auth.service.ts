import { SessionsService } from './sessions.service';
import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { config } from '../../config/app.config';
import { UsersService } from '../users/users.service';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { AuthDto } from './dto/auth.dto';
@Injectable()
export class AuthService {
  constructor(
    private jwt: JwtService,
    private sessions: SessionsService,
    private users: UsersService,
  ) {}
  logout(user: SessionClaims) {
    this.sessions.revoke(user.sid);
    return { ok: true };
  }
  async renew(user: SessionClaims) {
    const started = user.started ?? user.iat;
    const now = Math.floor(Date.now() / 1000);
    const remaining = started + config.maxSessionSeconds - now;
    if (
      !this.sessions.active(user.sid) ||
      !Number.isSafeInteger(started) ||
      started > now ||
      remaining <= 0
    ) {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
    const accessToken = await this.jwt.signAsync(
      { sid: user.sid, sub: user.sub, email: user.email, started, iat: now },
      { expiresIn: Math.min(config.tokenSeconds, remaining) },
    );
    return { accessToken };
  }

  canRegister(userId: string) {
    return !!config.ownerId && userId === config.ownerId;
  }
  async register(userId: string, b: AuthDto) {
    if (!this.canRegister(userId)) throw new ForbiddenException('Registration is restricted.');
    const email = b.email.toLowerCase().trim();
    if (await this.users.exists(email)) throw new BadRequestException('Account already exists');
    await this.users.register(email, b.password);
    return { created: true };
  }
  async login(b: AuthDto) {
    const user = await this.users.authenticate(b.email.toLowerCase().trim(), b.password);
    if (!user) throw new UnauthorizedException('Invalid credentials');
    return { accessToken: await this.sessions.issue(user.id, user.email) };
  }
}
