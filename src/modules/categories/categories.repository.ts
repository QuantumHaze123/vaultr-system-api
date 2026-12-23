import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
@Injectable()
export class CategoriesRepository {
  constructor(private readonly db: PrismaService) {}
  list(userId: string) {
    return this.db.category.findMany({
      where: { userId },
      select: { name: true },
      orderBy: { name: 'asc' },
    });
  }
  create(userId: string, key: string, name: string) {
    return this.db.category.create({ data: { userId, key, name }, select: { name: true } });
  }
  find(userId: string, key: string) {
    return this.db.category.findUnique({
      where: { userId_key: { userId, key } },
      select: { name: true },
    });
  }
}
