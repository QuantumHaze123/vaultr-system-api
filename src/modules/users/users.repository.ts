import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
const profileFields = { email: true, displayName: true, avatar: true } as const;
@Injectable()
export class UsersRepository {
  constructor(private readonly db: PrismaService) {}
  byEmail(email: string) {
    return this.db.user.findUnique({
      where: { email },
      select: { id: true, email: true, passwordHash: true },
    });
  }
  create(email: string, passwordHash: string) {
    return this.db.user.create({ data: { email, passwordHash }, select: { id: true } });
  }
  byId(id: string) {
    return this.db.user.findUnique({ where: { id }, select: { passwordHash: true } });
  }

  profile(id: string) {
    return this.db.user.findUniqueOrThrow({ where: { id }, select: profileFields });
  }
  updateProfile(
    id: string,
    data: { email?: string; displayName?: string | null; avatar?: string | null },
  ) {
    return this.db.user.update({ where: { id }, data, select: profileFields });
  }
}
