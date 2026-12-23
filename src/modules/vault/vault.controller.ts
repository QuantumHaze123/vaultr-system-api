import { Controller, Body, Param, Get, Post, Patch, Delete, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { EntryDto, UpdateDto } from './dto/credential.dto';
import { VaultService } from './vault.service';
@Controller('vault')
@UseGuards(JwtAuthGuard)
export class VaultController {
  constructor(private service: VaultService) {}
  @Get() list(@CurrentUser() user: SessionClaims) {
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
