import { DeleteItemsDto } from '../../common/batch-delete';
import { CalendarPageDto, calendarPage } from './calendar-page';
import {
  Query,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Header,
} from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CalendarService } from './calendar.service';
import { CalendarDto, UpdateCalendarDto, CalendarVersion } from './calendar.dto';
@Controller('calendar')
@UseGuards(JwtAuthGuard)
export class CalendarController {
  constructor(private service: CalendarService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: SessionClaims) {
    return this.service.list(user.sub);
  }
  @Get('list')
  @Header('Cache-Control', 'private, no-store')
  async page(@CurrentUser() user: SessionClaims, @Query() query: CalendarPageDto) {
    return calendarPage(await this.service.list(user.sub), query);
  }
  @Post() create(@CurrentUser() user: SessionClaims, @Body() input: CalendarDto) {
    return this.service.create(user.sub, input);
  }
  @Patch(':id') update(
    @CurrentUser() user: SessionClaims,
    @Param('id') id: string,
    @Body() input: UpdateCalendarDto,
  ) {
    return this.service.update(user.sub, id, input);
  }
  @Post('batch-delete')
  removeBatch(@CurrentUser() user: SessionClaims, @Body() input: DeleteItemsDto) {
    return this.service.removeBatch(user.sub, input.items);
  }
  @Delete(':id') remove(
    @CurrentUser() user: SessionClaims,
    @Param('id') id: string,
    @Body() input: CalendarVersion,
  ) {
    return this.service.remove(user.sub, id, input.version);
  }
}
