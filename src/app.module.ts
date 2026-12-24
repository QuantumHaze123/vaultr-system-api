import { PushModule } from './modules/push/push.module';
import { CalendarModule } from './modules/calendar/calendar.module';
import { ProfileModule } from './modules/profile/profile.module';
import { Module } from '@nestjs/common';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from './modules/auth/auth.module';
import { VaultModule } from './modules/vault/vault.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { NotesModule } from './modules/notes/notes.module';
@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 30 }]),
    AuthModule,
    ProfileModule,
    CategoriesModule,
    VaultModule,
    NotesModule,
    CalendarModule,
    PushModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
