import type { DateTime } from 'luxon';
import type { CalendarDto } from './calendar.dto';

// All-day dates stay local. Older entries used 09:00 before applying the lead time.
export function alertAnchor(item: CalendarDto, start: DateTime) {
  if (!item.allDay) return start;
  const [hour, minute] = (item.alertTime ?? '09:00').split(':').map(Number);
  return start.set({ hour, minute });
}
