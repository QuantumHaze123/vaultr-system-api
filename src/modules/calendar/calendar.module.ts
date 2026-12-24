import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { EncryptionModule } from '../../shared/encryption/encryption.module';
import { CalendarService } from './calendar.service';
import { CalendarRepository } from './calendar.repository';
import { CalendarController } from './calendar.controller';
@Module({
  imports: [PrismaModule, AuthModule, EncryptionModule],
  providers: [CalendarService, CalendarRepository],
  exports: [CalendarService],
  controllers: [CalendarController],
})
export class CalendarModule {}
