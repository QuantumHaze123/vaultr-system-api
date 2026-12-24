import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PushDevice } from '@prisma/client';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { IANAZone } from 'luxon';
import * as webpush from 'web-push';
import { PrismaService } from '../../database/prisma.service';
import { EncryptionService } from '../../shared/encryption/encryption.service';
import { CalendarService } from '../calendar/calendar.service';
import { dueAlert, dueAlerts } from './due';

export function endpointId(endpoint: string) {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new BadRequestException('Invalid browser subscription.');
  }
  const allowed = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
  if (
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !(
      allowed.includes(url.hostname) ||
      url.hostname.endsWith('.notify.windows.com') ||
      url.hostname.endsWith('.push.apple.com')
    )
  )
    throw new BadRequestException('Unsupported push provider.');
  return createHash('sha256').update(url.href).digest('hex');
}

@Injectable()
export class PushService {
  private vapid?: webpush.VapidKeys;
  private readonly logger = new Logger('BrowserAlerts');
  constructor(
    private db: PrismaService,
    private calendar: CalendarService,
    private encryption: EncryptionService,
  ) {}
  keys() {
    if (this.vapid) return this.vapid;
    try {
      const keys: webpush.VapidKeys = JSON.parse(readFileSync('.vault-push.key', 'utf8'));
      if (!keys.publicKey || !keys.privateKey) throw Error();
      this.vapid = keys;
      return keys;
    } catch {
      throw new ServiceUnavailableException('Push keys unavailable.');
    }
  }
  async subscribe(
    userId: string,
    data: { endpoint: string; p256dh: string; auth: string; zone: string },
  ) {
    this.keys();
    const { endpoint, p256dh, auth, zone } = data;
    const id = endpointId(endpoint);
    if (!IANAZone.isValidZone(zone) || Buffer.from(p256dh, 'base64url')[0] !== 4)
      throw new BadRequestException('Invalid subscription.');
    const subscription = this.encryption.encrypt(JSON.stringify({ endpoint, keys: { auth, p256dh } }));
    const row = await this.db.pushDevice.upsert({
      where: { id },
      create: { id, userId, zone, subscription },
      update: {},
      select: { userId: true },
    });
    if (row.userId !== userId)
      throw new ConflictException(
        'This browser is linked to another vault. Turn off alerts there first.',
      );
    await this.db.pushDevice.updateMany({ where: { id, userId }, data: { subscription, zone } });
    return { id };
  }
  async remove(userId: string, id: string) {
    await this.db.pushDevice.deleteMany({ where: { userId, id } });
    return { ok: true };
  }
  private async send(
    device: PushDevice,
    payload:
      | { kind: 'test' }
      | { kind: 'event' | 'reminder'; key: string; time: string; title?: string },
  ) {
    const sub: webpush.PushSubscription = JSON.parse(this.encryption.decrypt(device.subscription));
    if (endpointId(sub.endpoint) !== device.id) throw Error('Invalid device');
    try {
      await webpush.sendNotification(sub, JSON.stringify(payload), {
        // Scheduled alerts can wait for a disconnected browser. Tests should expire promptly.
        TTL: payload.kind === 'test' ? 300 : 86400,
        timeout: 10000,
        urgency: 'high',
        vapidDetails: { ...this.keys(), subject: process.env.VAPID_SUBJECT || 'mailto:admin@localhost' },
      });
    } catch (e) {
      if ([404, 410].includes((e as { statusCode: number }).statusCode)) {
        await this.remove(device.userId, device.id);
        throw new NotFoundException('Browser subscription expired. Enable notifications again.');
      }
      throw new ServiceUnavailableException('Push delivery failed.');
    }
  }
  async test(userId: string, id: string) {
    const device = await this.db.pushDevice.findFirst({ where: { userId, id } });
    if (!device)
      throw new NotFoundException('Browser subscription expired. Enable notifications again.');
    await this.send(device, { kind: 'test' });
    return { ok: true };
  }
  async history(userId: string) {
    return this.db.pushDelivery.findMany({
      where: { device: { userId }, sent: true },
      select: { occurrence: true, kind: true, due: true, read: true },
      distinct: ['occurrence'],
      orderBy: { due: 'desc' },
      take: 30,
    });
  }
  async read(userId: string) {
    await this.db.pushDelivery.updateMany({
      where: { device: { userId }, sent: true, read: false },
      data: { read: true },
    });
    return { ok: true };
  }

  // A unique claim prevents duplicate sends on overlapping ticks or restarts.
  private async notify(device: PushDevice, alert: NonNullable<ReturnType<typeof dueAlert>>) {
    if (alert.at < device.createdAt.getTime()) return;
    const where = { deviceId: device.id, occurrence: alert.key };
    const claim = await this.db.pushDelivery.createMany({
      data: [{ ...where, due: new Date(alert.at), kind: alert.kind }],
      skipDuplicates: true,
    });
    if (!claim.count) return;
    try {
      await this.send(device, {
        kind: alert.kind,
        title: alert.title,
        time: alert.time,
        key: alert.key,
      });
    } catch (e) {
      await this.db.pushDelivery.deleteMany({ where: { ...where, sent: false } });
      throw e;
    }
    await this.db.pushDelivery.updateMany({ where, data: { sent: true } });
  }

  @Cron('*/30 * * * * *', { waitForCompletion: true })
  async tick() {
    try {
      const devices = await this.db.pushDevice.findMany({ orderBy: { userId: 'asc' } });
      let owner = '';
      let items: Awaited<ReturnType<CalendarService['list']>> = [];
      for (const device of devices) {
        if (owner !== device.userId) {
          try {
            items = await this.calendar.list(device.userId);
            owner = device.userId;
          } catch {
            this.logger.warn('Calendar unavailable.');
            continue;
          }
        }
        for (const item of items) {
          for (const alert of dueAlerts(item, device.zone, Date.now()))
            try {
              await this.notify(device, alert);
            } catch {
              this.logger.warn('Browser delivery unavailable.');
            }
        }
      }
    } catch {
      this.logger.warn('Push scheduler temporarily unavailable.');
    }
  }
  @Cron('0 15 3 * * *')
  async cleanup() {
    try {
      await this.db.pushDelivery.deleteMany({
        where: { due: { lt: new Date(Date.now() - 30 * 86400000) } },
      });
    } catch {
      this.logger.warn('Could not expire old delivery records.');
    }
  }
}
