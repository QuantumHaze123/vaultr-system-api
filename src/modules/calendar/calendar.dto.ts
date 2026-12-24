import {
  IsArray,
  IsObject,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  Max,
  ValidateIf,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
export class CalendarDto {
  @IsIn(['event', 'reminder']) kind!: 'event' | 'reminder';
  @IsString() @Matches(/\S/) @MaxLength(120) title!: string;
  @IsString() @MaxLength(2000) details!: string;
  @IsBoolean() allDay!: boolean;
  @IsString() @MaxLength(24) start!: string;
  @IsString() @MaxLength(24) end!: string;
  @IsIn([-1, 0, 5, 10, 15, 30, 60, 1440]) alertMinutes!: number;
  @ValidateIf((_, value) => value !== undefined)
  @Matches(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
  alertTime?: string;
  @IsBoolean() done!: boolean;
  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  snoozes?: Record<string, number>;
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['daily', 'weekly', 'monthly', 'yearly'])
  repeat?: 'daily' | 'weekly' | 'monthly' | 'yearly';
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  weekdays?: number[];
  @ValidateIf((_, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(365)
  interval?: number;
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  repeatUntil?: string;
  @ValidateIf((_, v) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(5000)
  @ArrayUnique()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { each: true })
  completed?: string[];
}
export class UpdateCalendarDto extends CalendarDto {
  @IsInt() @Min(1) version!: number;
}
export class CalendarVersion {
  @IsInt() @Min(1) version!: number;
}
