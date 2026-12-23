import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { HashingModule } from '../../shared/hashing/hashing.module';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';
@Module({
  imports: [PrismaModule, HashingModule],
  providers: [UsersRepository, UsersService],
  exports: [UsersService],
  controllers: [],
})
export class UsersModule {}
