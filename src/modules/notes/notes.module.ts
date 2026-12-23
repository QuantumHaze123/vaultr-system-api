import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { UsersModule } from '../users/users.module';
import { EncryptionModule } from '../../shared/encryption/encryption.module';
import { NotesService } from './notes.service';
import { NotesRepository } from './notes.repository';
import { NotesController } from './notes.controller';
@Module({
  imports: [PrismaModule, AuthModule, UsersModule, EncryptionModule],
  providers: [NotesService, NotesRepository],
  exports: [NotesService],
  controllers: [NotesController],
})
export class NotesModule {}
