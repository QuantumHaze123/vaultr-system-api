import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class UsersRepository {
  constructor(private readonly db: PrismaService) {}
  byEmail(email: string) {
    return this.db.user.findUnique({ where: { email } });
  }
  create(email: string, passwordHash: string) {
    return this.db.user.create({ data: { email, passwordHash } });
  }
  byId(id: string) {
    return this.db.user.findUnique({ where: { id }, select: { passwordHash: true } });
  }
}
