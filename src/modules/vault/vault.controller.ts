import { Throttle } from '@nestjs/throttler';
import {
  Controller,
  UnauthorizedException,
  Body,
  Param,
  Get,
  Post,
  Patch,
  Delete,
  Header,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EntryDto, UpdateDto } from './dto/credential.dto';
import { VaultService } from './vault.service';
import { PasskeysService } from '../auth/passkeys.service';
import { IsOptional, IsObject, IsString, IsUUID, MinLength } from 'class-validator';
import type { AuthenticationResponseJSON } from '@simplewebauthn/server';

class AccessDto {
  @IsOptional() @IsString() @MinLength(1) password?: string;
  @IsOptional() @IsUUID() ticket?: string;
  @IsOptional() @IsObject() response?: AuthenticationResponseJSON;
}

@Controller('vault')
@UseGuards(JwtAuthGuard)
export class VaultController {
  constructor(
    private service: VaultService,
    private keys: PasskeysService,
  ) {}
  @Post(':id/password/options')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  options(@CurrentUser() user: SessionClaims, @Param('id') id: string) {
    return this.keys.passwordOptions(user.sub, id);
  }
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post(':id/password')
  @HttpCode(200)
  @Header('Cache-Control', 'private, no-store')
  async password(@CurrentUser() user: SessionClaims, @Param('id') id: string, @Body() proof: AccessDto) {
    if (proof?.password && !proof.ticket && !proof.response) {
      await this.keys.checkPassword(user.sub, proof.password);
    } else if (proof?.ticket && proof.response && !proof.password) {
      await this.keys.verifyPasswordAccess(user.sub, id, proof.ticket, proof.response);
    } else {
      throw new UnauthorizedException('Verify with your passkey or account password.');
    }
    return this.service.password(user.sub, id);
  }
  @Header('Cache-Control', 'private, no-store')
  @Get()
  list(@CurrentUser() user: SessionClaims) {
    return this.service.list(user.sub);
  }
  @Post() create(@CurrentUser() user: SessionClaims, @Body() input: EntryDto) {
    return this.service.create(user.sub, input);
  }
  @Patch(':id') update(
    @CurrentUser() user: SessionClaims,
    @Param('id') id: string,
    @Body() input: UpdateDto,
  ) {
    return this.service.update(user.sub, id, input);
  }
  @Delete(':id') remove(@CurrentUser() user: SessionClaims, @Param('id') id: string) {
    return this.service.remove(user.sub, id);
  }
}
