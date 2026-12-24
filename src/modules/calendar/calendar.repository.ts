import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class CalendarRepository {
  constructor(private readonly db: PrismaService) {}
  list(userId: string) {
    return this.db.calendarItem.findMany({ where: { userId } });
  }
  create(userId: string, content: string) {
    return this.db.calendarItem.create({ data: { userId, content } });
  }
  update(userId: string, id: string, version: number, content: string) {
    return this.db.calendarItem.updateManyAndReturn({
      where: { id, userId, version },
      data: { content, version: { increment: 1 } },
    });
  }
  remove(userId: string, id: string, version: number) {
    return this.db.calendarItem.deleteMany({ where: { id, userId, version } });
  }
}
