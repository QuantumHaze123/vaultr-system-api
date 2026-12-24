import { alertAnchor } from './alert-time';
import { BadRequestException } from '@nestjs/common';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { DateTime, IANAZone } from 'luxon';
import { PageDto, paginate } from '../../common/page.dto';
import type { CalendarDto } from './calendar.dto';

export class CalendarPageDto extends PageDto {
  @IsIn(['events', 'past', 'reminders', 'recurring', 'completed']) view!: string;
  @IsString() @MaxLength(80) zone!: string;
}
type Item = CalendarDto & { id: string; version: number };
type Slot = { item: Item; time: number; date?: DateTime };

// Advance from the original local date, so month ends and DST never shift the series anchor.
function seriesSlots(item: Item, anchor: DateTime, today: DateTime, view: string): Slot[] {
  const step = item.interval ?? 1;
  const completed = new Set(item.completed);
  const weekdays = item.weekdays ?? [anchor.weekday % 7];
  const first = anchor.startOf('day');
  function at(day: DateTime) {
    const key = day.toISODate();
    if (!key || day < first || (item.repeatUntil && key > item.repeatUntil)) return;
    const days = Math.round(day.diff(first, 'days').days);
    if (item.repeat === 'weekly') {
      if (!weekdays.includes(day.weekday % 7) || Math.floor((days + (first.weekday % 7)) / 7) % step)
        return;
    } else if (item.repeat === 'daily') {
      if (days % step) return;
    } else {
      const months = (day.year - anchor.year) * 12 + day.month - anchor.month;
      if (
        months % (step * (item.repeat === 'yearly' ? 12 : 1)) ||
        anchor.plus({ months }).toISODate() !== key
      )
        return;
    }
    const date = anchor.plus({ days });
    return { item, time: date.toMillis(), date };
  }
  if (view === 'completed')
    return [...completed].flatMap((key) => at(DateTime.fromISO(key, { zone: anchor.zoneName! })) ?? []);
  const threshold = today.toMillis();
  let day = today > first ? today.startOf('day') : first;
  // Jump directly to the next eligible cycle, including skipped weeks.
  for (let n = 0; n <= completed.size + 1; n++) {
    if (!day.isValid || day.year > 9999 || (item.repeatUntil && day.toISODate()! > item.repeatUntil))
      break;
    const days = Math.round(day.diff(first, 'days').days);
    if (item.repeat === 'weekly') {
      const cycle = step * 7;
      const delta = Math.min(
        ...weekdays.map((w) => (((w - (first.weekday % 7) - days) % cycle) + cycle) % cycle),
      );
      day = day.plus({ days: delta });
    } else if (item.repeat === 'daily') day = first.plus({ days: Math.ceil(days / step) * step });
    else {
      const cycle = step * (item.repeat === 'yearly' ? 12 : 1);
      let months = Math.floor(((day.year - first.year) * 12 + day.month - first.month) / cycle) * cycle;
      if (first.plus({ months }) < day) months += cycle;
      day = first.plus({ months });
    }
    const slot = at(day);
    if (!slot) break;
    if (slot.time >= threshold && !completed.has(day.toISODate()!)) return [slot];
    day = day.plus({ days: 1 });
  }
  return view === 'recurring' ? [{ item, time: anchor.toMillis() }] : [];
}

export function calendarPage(records: Item[], query: CalendarPageDto, now = Date.now()) {
  const { zone, view } = query;
  if (!IANAZone.isValidZone(zone)) throw new BadRequestException('Invalid time zone.');
  const today = DateTime.fromMillis(now, { zone }).startOf('day');
  const events = view === 'events' || view === 'past';
  const alerts: Item[] = [];
  const slots: Slot[] = [];
  for (const item of records) {
    const start = DateTime.fromISO(item.start, { zone });
    const anchor = alertAnchor(item, start);
    const at = anchor.toMillis() - item.alertMinutes * 60000;
    // The browser's bell and snooze controls need recent and imminent alerts across pages.
    if (!item.done && item.alertMinutes >= 0 && at <= now + 300000) {
      const lead = item.alertMinutes * 60000;
      const recentSnooze = Object.values(item.snoozes ?? {}).some((until) => until >= now - 86400000);
      const next = item.repeat
        ? seriesSlots(item, anchor, DateTime.fromMillis(now - 86400000 + lead, { zone }), 'reminders')[0]
            ?.time
        : anchor.toMillis();
      if (
        recentSnooze ||
        (next !== undefined && next - lead >= now - 86400000 && next - lead <= now + 300000)
      )
        alerts.push(item);
    }
    if (events) {
      if (item.kind !== 'event') continue;
      const past = item.allDay ? item.end < today.toISODate()! : Date.parse(item.end) <= now;
      if (past === (view === 'past')) slots.push({ item, time: start.toMillis() });
    } else if (item.kind === 'reminder') {
      if (item.repeat) slots.push(...seriesSlots(item, anchor, today, view));
      else if (view !== 'recurring' && item.done === (view === 'completed'))
        slots.push({ item, time: anchor.toMillis() });
    }
  }
  const desc = view === 'past' || view === 'completed';
  slots.sort((a, b) => (desc ? b.time - a.time : a.time - b.time) || a.item.id.localeCompare(b.item.id));
  const page = paginate(slots, query);
  const items = page.items.map(({ item, date }) => {
    if (!date) return item;
    const start = item.allDay ? date.toISODate()! : date.toJSDate().toISOString();
    return { ...item, start, end: start, done: view === 'completed', series: item };
  });
  return { ...page, items, alerts };
}
