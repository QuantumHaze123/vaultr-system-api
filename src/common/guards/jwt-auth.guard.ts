import { SessionsService } from '../../modules/auth/sessions.service';
import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SessionClaims } from '../interfaces/session-claims';
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private jwt: JwtService,
    private sessions: SessionsService,
  ) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    try {
      if (!token) throw new UnauthorizedException();
      const claims = await this.jwt.verifyAsync<SessionClaims>(token);
      if (!this.sessions.active(claims.sid)) throw new UnauthorizedException();
      req.user = claims;
      return true;
    } catch {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
  }
}
