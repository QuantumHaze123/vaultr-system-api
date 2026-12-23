import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { SessionClaims } from '../interfaces/session-claims';
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): SessionClaims => ctx.switchToHttp().getRequest().user,
);
