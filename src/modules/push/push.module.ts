import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from '../../database/prisma.module';
import { EncryptionModule } from '../../shared/encryption/encryption.module';
import { AuthModule } from '../auth/auth.module';
import { CalendarModule } from '../calendar/calendar.module';
import { PushController } from './push.controller';
import { PushService } from './push.service';
@Module({
  imports: [ScheduleModule.forRoot(), PrismaModule, EncryptionModule, AuthModule, CalendarModule],
  controllers: [PushController],
  providers: [PushService],
})
export class PushModule {}
