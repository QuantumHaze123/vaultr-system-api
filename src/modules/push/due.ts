import { alertAnchor } from '../calendar/alert-time';
import { DateTime } from 'luxon';
import type { CalendarDto } from '../calendar/calendar.dto';

// Resolve a snoozed occurrence against the current series so a completed or
// rescheduled item can never fire from an obsolete snooze.
export function dueAlerts(item: CalendarDto & { id: string }, zone: string, now: number) {
  const normal = dueAlert(item, zone, now);
  const alerts = normal && !item.snoozes?.[normal.at] ? [normal] : [];
  for (const [original, at] of Object.entries(item.snoozes ?? {})) {
    if (at > now || now - at >= 300000) continue;
    const source = dueAlert(item, zone, Number(original));
    if (source && source.at === Number(original))
      alerts.push({ ...source, at, key: source.key + '-s' + at });
  }
  return alerts;
}

export function dueAlert(item: CalendarDto & { id: string }, zone: string, now: number) {
  if (item.done || item.alertMinutes < 0) return;
  const lead = item.alertMinutes * 60000;
  const anchor = DateTime.fromISO(item.start, { zone });
  if (!anchor.isValid) return;
  const start = alertAnchor(item, anchor);
  // Look back five minutes across midnight, including early alerts for tomorrow.
  for (const delta of [0, 300000]) {
    const day = DateTime.fromMillis(now + lead - delta, { zone }).startOf('day');
    const date = day.toISODate();
    if (
      !date ||
      day < anchor.startOf('day') ||
      (item.repeatUntil && date > item.repeatUntil) ||
      item.completed?.includes(date)
    )
      continue;
    const days = Math.round(day.diff(anchor.startOf('day'), 'days').days);
    const step = item.interval ?? 1;
    let occurrence = start;
    if (item.repeat === 'daily') {
      if (days % step) continue;
      occurrence = start.plus({ days });
    } else if (item.repeat === 'weekly') {
      const weekday = anchor.weekday % 7;
      if (
        !(item.weekdays ?? [weekday]).includes(day.weekday % 7) ||
        Math.floor((days + weekday) / 7) % step
      )
        continue;
      occurrence = start.plus({ days });
    } else if (item.repeat) {
      const months = (day.year - start.year) * 12 + day.month - start.month;
      if (months % (step * (item.repeat === 'yearly' ? 12 : 1))) continue;
      occurrence = start.plus({ months });
    }
    const at = occurrence.toMillis() - lead;
    if (occurrence.toISODate() === date && at <= now && now - at < 300000)
      return {
        at,
        kind: item.kind,
        title: item.kind === 'reminder' ? item.title : undefined,
        key: item.id + '-' + at,
        time: occurrence.setLocale('en').toFormat(item.allDay ? "MMM d '· All day'" : 'MMM d · h:mm a'),
      };
  }
}
