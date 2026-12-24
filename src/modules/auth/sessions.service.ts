import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { config } from '../../config/app.config';

// One local Nest process. Restarting it invalidates all outstanding sessions.
@Injectable()
export class SessionsService {
  private readonly live = new Map<string, NodeJS.Timeout>();
  constructor(private readonly jwt: JwtService) {}

  async issue(sub: string, email: string) {
    const sid = randomUUID();
    const token = await this.jwt.signAsync({ sub, email, sid });
    this.live.set(sid, setTimeout(() => this.live.delete(sid), config.maxSessionSeconds * 1000).unref());
    return token;
  }
  active(sid: string) {
    return this.live.has(sid);
  }
  revoke(sid: string) {
    clearTimeout(this.live.get(sid));
    this.live.delete(sid);
  }
}
