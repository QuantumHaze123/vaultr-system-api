import { IsIn, IsString, MaxLength, ValidateIf } from 'class-validator';

import { PageDto } from '../../../common/page.dto';
export class ListDto extends PageDto {
  @ValidateIf((_, v) => v !== undefined) @IsIn(['default', 'asc', 'desc']) order?:
    | 'default'
    | 'asc'
    | 'desc';
  @ValidateIf((_, v) => v !== undefined) @IsIn(['all', 'passwords', 'favorites']) view?: string;
  @ValidateIf((_, v) => v !== undefined) @IsIn(['true', 'false']) reused?: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(80) category?: string;
  @ValidateIf((_, v) => v !== undefined) @IsString() @MaxLength(512) search?: string;
}
