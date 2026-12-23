import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CategoriesModule } from '../categories/categories.module';
import { EncryptionModule } from '../../shared/encryption/encryption.module';
import { VaultService } from './vault.service';
import { VaultRepository } from './vault.repository';
import { VaultController } from './vault.controller';
@Module({
  imports: [PrismaModule, AuthModule, CategoriesModule, EncryptionModule],
  providers: [VaultService, VaultRepository],
  exports: [VaultService],
  controllers: [VaultController],
})
export class VaultModule {}
