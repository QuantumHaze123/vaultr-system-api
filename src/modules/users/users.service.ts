import { Injectable } from '@nestjs/common';
import { UsersRepository } from './users.repository';
import { HashingService } from '../../shared/hashing/hashing.service';
@Injectable()
export class UsersService {
  constructor(
    private users: UsersRepository,
    private hashing: HashingService,
  ) {}
  async register(email: string, password: string) {
    return this.users.create(email, await this.hashing.hash(password));
  }
  exists(email: string) {
    return this.users.byEmail(email).then(Boolean);
  }
  async authenticate(email: string, password: string) {
    const user = await this.users.byEmail(email);
    return user && (await this.hashing.matches(password, user.passwordHash))
      ? { id: user.id, email: user.email }
      : null;
  }
  async verifyPassword(id: string, password: string) {
    const user = await this.users.byId(id);
    return !!user && this.hashing.matches(password, user.passwordHash);
  }
}
