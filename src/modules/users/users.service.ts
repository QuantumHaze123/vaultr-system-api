import { Prisma } from '@prisma/client';
import { UpdateProfileDto } from './update-profile.dto';
import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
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

  profile(id: string) {
    return this.users.profile(id);
  }
  async updateProfile(id: string, input: UpdateProfileDto) {
    const data: { email?: string; displayName?: string | null; avatar?: string | null } = {};
    if (input.email !== undefined) {
      if (!input.currentPassword || !(await this.verifyPassword(id, input.currentPassword)))
        throw new UnauthorizedException('Enter your current account password to change your email.');
      data.email = input.email.trim().toLowerCase();
    }
    if (input.displayName !== undefined) data.displayName = input.displayName.trim() || null;
    if (input.avatar !== undefined) {
      if (input.avatar !== null) {
        const png = Buffer.from(input.avatar.slice('data:image/png;base64,'.length), 'base64');
        if (
          png.length < 45 ||
          png.toString('ascii', 12, 16) !== 'IHDR' ||
          png.readUInt32BE(16) !== 112 ||
          png.readUInt32BE(20) !== 112
        )
          throw new BadRequestException('Invalid avatar dimensions.');
      }
      data.avatar = input.avatar;
    }
    if (!Object.keys(data).length) throw new BadRequestException('No profile changes.');
    try {
      return await this.users.updateProfile(id, data);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('That email address is already in use.');
      throw error;
    }
  }
}
