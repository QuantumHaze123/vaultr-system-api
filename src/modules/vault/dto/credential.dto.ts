import {
  IsString,
  IsBoolean,
  IsIn,
  IsOptional,
  MinLength,
  MaxLength,
  ValidateIf,
} from 'class-validator';
export class SignInDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['password', 'mpin', 'google', 'github'])
  signInMethod?: 'password' | 'mpin' | 'google' | 'github';

  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  password?: string;
}

export class EntryDto extends SignInDto {
  @IsString() @MinLength(1) title!: string;
  @IsString() @MinLength(1) username!: string;
  @IsOptional() @IsString() url?: string;
  @IsOptional() @IsString() @MaxLength(40) category?: string;
}
export class UpdateDto extends SignInDto {
  @IsOptional() @IsString() @MinLength(1) title?: string;
  @IsOptional() @IsString() @MinLength(1) username?: string;
  @IsOptional() @IsString() url?: string;
  @IsOptional() @IsString() @MaxLength(40) category?: string;
  @IsOptional() @IsBoolean() favorite?: boolean;
}
