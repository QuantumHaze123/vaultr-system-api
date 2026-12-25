import { checkDeleted } from '../../common/batch-delete';
import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class VaultRepository {
  constructor(private readonly db: PrismaService) {}
  reused(userId: string) {
    return this.db.entry.groupBy({
      by: ['reuseTag'],
      where: { userId, reuseTag: { not: null } },
      _count: { id: true },
      having: { id: { _count: { gt: 1 } } },
    });
  }
  groups(userId: string) {
    return this.db.entry.groupBy({
      by: ['signInMethod', 'category', 'favorite'],
      where: { userId },
      _count: { id: true },
    });
  }
  usernames(where: Prisma.EntryWhereInput) {
    return this.db.entry.findMany({ where, select: { id: true, username: true } });
  }
  count(where: Prisma.EntryWhereInput) {
    return this.db.entry.count({ where });
  }
  list(where: Prisma.EntryWhereInput, skip: number, take: number, order?: 'default' | 'asc' | 'desc') {
    return this.db.entry.findMany({
      where,
      skip,
      take,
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
      orderBy:
        order && order !== 'default'
          ? [{ title: order }, { id: 'asc' }]
          : [{ createdAt: 'desc' }, { id: 'asc' }],
    });
  }
  password(userId: string, id: string) {
    return this.db.entry.findFirst({
      where: { userId, id, signInMethod: { in: ['password', 'mpin'] } },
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
  removeBatch(userId: string, ids: string[]) {
    return this.db.$transaction(async (tx) => {
      const result = await tx.entry.deleteMany({ where: { userId, id: { in: ids } } });
      return checkDeleted(ids.length, result);
    });
  }
  remove(userId: string, id: string) {
    return this.db.entry.deleteMany({ where: { userId, id } });
  }
}
