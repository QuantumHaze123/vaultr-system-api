import { ConflictException } from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsObject,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';

export class DeleteEntriesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  ids: string[];
}

export class VersionedId {
  @IsUUID('4') id: string;
  @IsInt() @Min(1) version: number;
}

export class DeleteItemsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((row: VersionedId) => row?.id)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => VersionedId)
  items: VersionedId[];
}

// Call inside the transaction so a stale or inaccessible row rolls back the entire batch.
export function checkDeleted(expected: number, result: { count: number }) {
  if (expected !== result.count)
    throw new ConflictException('Selection changed. Refresh and try again.');
  return result;
}
