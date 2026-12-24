import { checkDeleted, VersionedId } from '../../common/batch-delete';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class NotesRepository {
  constructor(private readonly db: PrismaService) {}
  current(userId: string, id: string, version: number) {
    return this.db.note.findFirst({ where: { id, userId, version }, select: { content: true } });
  }
  count(userId: string) {
    return this.db.note.count({ where: { userId } });
  }
  list(userId: string, skip: number, take: number) {
    return this.db.note.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      skip,
      take,
    });
  }
  create(userId: string, content: string) {
    return this.db.note.create({ data: { userId, content } });
  }
  update(userId: string, id: string, version: number, content: string) {
    return this.db.note.updateManyAndReturn({
      where: { id, userId, version },
      data: { content, version: { increment: 1 } },
    });
  }
  selected(userId: string, items: VersionedId[]) {
    return this.db.note.findMany({
      where: { userId, OR: items.map(({ id, version }) => ({ id, version })) },
    });
  }
  removeBatch(userId: string, items: VersionedId[]) {
    return this.db.$transaction(async (tx) => {
      const result = await tx.note.deleteMany({
        where: { userId, OR: items.map(({ id, version }) => ({ id, version })) },
      });
      return checkDeleted(items.length, result);
    });
  }
  remove(userId: string, id: string, version: number) {
    return this.db.note.deleteMany({ where: { id, userId, version } });
  }
}
