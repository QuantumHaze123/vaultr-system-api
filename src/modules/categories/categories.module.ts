import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CategoriesService } from './categories.service';
import { CategoriesRepository } from './categories.repository';
import { CategoriesController } from './categories.controller';
@Module({
  imports: [PrismaModule, AuthModule],
  providers: [CategoriesService, CategoriesRepository],
  exports: [CategoriesService],
  controllers: [CategoriesController],
})
export class CategoriesModule {}
