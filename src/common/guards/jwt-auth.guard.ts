import { Injectable, CanActivate, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { SessionClaims } from '../interfaces/session-claims';
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwt: JwtService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    try {
      req.user = await this.jwt.verifyAsync<SessionClaims>(token);
      return true;
    } catch {
      throw new UnauthorizedException({ code: 'SESSION_EXPIRED', message: 'Please sign in again.' });
    }
  }
}
