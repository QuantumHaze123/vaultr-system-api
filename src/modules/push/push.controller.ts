import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsString, MaxLength, Matches } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SessionClaims } from '../../common/interfaces/session-claims';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PushService } from './push.service';

class DeviceDto {
  @IsString() @Matches(/^[a-f0-9]{64}$/) id!: string;
}
class SubscriptionDto {
  @IsString() @MaxLength(2048) endpoint!: string;
  @IsString() @Matches(/^[\w-]{87}$/) p256dh!: string;
  @IsString() @Matches(/^[\w-]{22}$/) auth!: string;
  @IsString() @MaxLength(80) zone!: string;
}
@Controller('push')
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private push: PushService) {}
  @Get('key') key() {
    return { publicKey: this.push.keys().publicKey };
  }
  @Post('subscribe') subscribe(@CurrentUser() u: SessionClaims, @Body() data: SubscriptionDto) {
    return this.push.subscribe(u.sub, data);
  }
  @Post('remove') remove(@CurrentUser() u: SessionClaims, @Body() data: DeviceDto) {
    return this.push.remove(u.sub, data.id);
  }
  @Throttle({ default: { limit: 4, ttl: 60000 } })
  @Post('test')
  test(@CurrentUser() u: SessionClaims, @Body() data: DeviceDto) {
    return this.push.test(u.sub, data.id);
  }
  @Get('history') history(@CurrentUser() u: SessionClaims) {
    return this.push.history(u.sub);
  }
  @Post('read') read(@CurrentUser() u: SessionClaims) {
    return this.push.read(u.sub);
  }
}
