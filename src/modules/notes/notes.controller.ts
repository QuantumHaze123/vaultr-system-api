import { Throttle } from '@nestjs/throttler';
import { Controller, Body, Param, Header, Get, Post, Patch, Delete, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { NoteDto, EditNoteDto, NoteVersion, UnlockNoteDto } from './dto/note.dto';
import { NotesService } from './notes.service';
@Controller('notes')
@UseGuards(JwtAuthGuard)
export class NotesController {
  constructor(private service: NotesService) {}
  @Get('count')
  @Header('Cache-Control', 'private, no-store')
  count(@CurrentUser() user: SessionClaims) {
    return this.service.count(user.sub);
  }
  @Get() list(@CurrentUser() user: SessionClaims) {
    return this.service.list(user.sub);
  }
  @Post() create(@CurrentUser() user: SessionClaims, @Body() input: NoteDto) {
    return this.service.create(user.sub, input);
  }
  @Patch(':id') update(
    @CurrentUser() user: SessionClaims,
    @Param('id') id: string,
    @Body() input: EditNoteDto,
  ) {
    return this.service.update(user.sub, id, input);
  }
  @Delete(':id') remove(
    @CurrentUser() user: SessionClaims,
    @Param('id') id: string,
    @Body() input: NoteVersion,
  ) {
    return this.service.remove(user.sub, id, input);
  }
  @Throttle({ default: { limit: 6, ttl: 60000 } })
  @Post(':id/unlock')
  unlock(@CurrentUser() user: SessionClaims, @Param('id') id: string, @Body() input: UnlockNoteDto) {
    return this.service.unlock(user.sub, id, input);
  }
}
