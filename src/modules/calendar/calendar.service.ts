import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { CalendarItem } from '@prisma/client';
import { EncryptionService } from '../../shared/encryption/encryption.service';
import { CalendarRepository } from './calendar.repository';
import { CalendarDto, UpdateCalendarDto } from './calendar.dto';

function valid(value: string, allDay: boolean) {
  const date = new Date(value);
  return (
    Number.isFinite(date.valueOf()) &&
    (allDay ? date.toISOString().slice(0, 10) : date.toISOString()) === value
  );
}
@Injectable()
export class CalendarService {
  constructor(
    private items: CalendarRepository,
    private encryption: EncryptionService,
  ) {}
  private encode({
    title,
    details,
    kind,
    start,
    end,
    allDay,
    alertMinutes,
    done,
    repeat,
    interval,
    weekdays,
    repeatUntil,
    completed,
  }: CalendarDto) {
    if (!valid(start, allDay) || !valid(end, allDay))
      throw new BadRequestException('Invalid calendar date.');
    if (kind === 'event' && (done || (allDay ? end < start : end <= start)))
      throw new BadRequestException('Check the event end date and time.');
    if (kind === 'reminder' && (start !== end || alertMinutes < 0))
      throw new BadRequestException('Check the reminder time.');
    if (weekdays !== undefined && repeat !== 'weekly')
      throw new BadRequestException('Weekdays require a weekly reminder.');
    if (repeat) {
      if (kind !== 'reminder' || done || completed?.some((day) => !valid(day, true)))
        throw new BadRequestException('Invalid reminder series.');
      // Timed reminders are stored in UTC, while the last date is local.
      if (repeatUntil !== undefined && (!valid(repeatUntil, true) || (allDay && repeatUntil < start)))
        throw new BadRequestException('Invalid repeat end date.');
    } else if (interval !== undefined || repeatUntil !== undefined || completed !== undefined) {
      throw new BadRequestException('Choose a repeat frequency.');
    }
    return this.encryption.encrypt(
      JSON.stringify({
        title: title.trim(),
        details,
        kind,
        start,
        end,
        allDay,
        alertMinutes,
        done,
        repeat,
        interval,
        weekdays,
        repeatUntil,
        completed,
      }),
    );
  }
  private decode(row?: CalendarItem) {
    if (!row) throw new ConflictException('This item changed or was deleted. Refresh the calendar.');
    return {
      ...(JSON.parse(this.encryption.decrypt(row.content)) as CalendarDto),
      id: row.id,
      version: row.version,
    };
  }
  async list(userId: string) {
    return (await this.items.list(userId)).map((item) => this.decode(item));
  }
  async create(userId: string, input: CalendarDto) {
    return this.decode(await this.items.create(userId, this.encode(input)));
  }
  async update(userId: string, id: string, input: UpdateCalendarDto) {
    const [row] = await this.items.update(userId, id, input.version, this.encode(input));
    return this.decode(row);
  }
  async remove(userId: string, id: string, version: number) {
    const { count } = await this.items.remove(userId, id, version);
    if (!count) throw new ConflictException('This item changed or was deleted. Refresh the calendar.');
    return { ok: true };
  }
}
