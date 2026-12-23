import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class VaultRepository {
  constructor(private readonly db: PrismaService) {}
  list(userId: string) {
    return this.db.entry.findMany({ where: { userId }, orderBy: { createdAt: 'desc' } });
  }
  find(userId: string, id: string) {
    return this.db.entry.findFirst({ where: { userId, id } });
  }
  create(data: Prisma.EntryUncheckedCreateInput) {
    return this.db.entry.create({ data, select: { id: true } });
  }
  update(userId: string, id: string, data: Prisma.EntryUpdateInput) {
    return this.db.entry.update({ where: { id, userId }, data });
  }
  remove(userId: string, id: string) {
    return this.db.entry.deleteMany({ where: { userId, id } });
  }
}
