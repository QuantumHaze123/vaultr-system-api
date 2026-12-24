import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class VaultRepository {
  constructor(private readonly db: PrismaService) {}
  list(userId: string) {
    return this.db.entry.findMany({
      where: { userId },
      select: {
        id: true,
        title: true,
        username: true,
        signInMethod: true,
        reuseTag: true,
        url: true,
        category: true,
        favorite: true,
        createdAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }
  password(userId: string, id: string) {
    return this.db.entry.findFirst({
      where: { userId, id, signInMethod: 'password' },
      select: { passwordCipher: true },
    });
  }
  find(userId: string, id: string) {
    return this.db.entry.findFirst({ where: { userId, id }, select: { signInMethod: true } });
  }
  create(data: Prisma.EntryUncheckedCreateInput) {
    return this.db.entry.create({ data, select: { id: true } });
  }
  update(userId: string, id: string, data: Prisma.EntryUpdateInput) {
    return this.db.entry.update({ where: { id, userId }, data, select: { id: true } });
  }
  remove(userId: string, id: string) {
    return this.db.entry.deleteMany({ where: { userId, id } });
  }
}
