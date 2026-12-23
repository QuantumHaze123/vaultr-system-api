import {
  IsString,
  IsBoolean,
  IsInt,
  IsOptional,
  Min,
  MinLength,
  MaxLength,
  ValidateIf,
} from 'class-validator';
export class NoteDto {
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  accountLocked?: boolean;
  @IsString() @MaxLength(120) title!: string;
  @IsString() @MaxLength(16000) body!: string;
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @MaxLength(90000)
  sealed?: string;
}
export class UnlockNoteDto {
  @IsString() @MinLength(1) password!: string;
  @IsInt() @Min(1) version!: number;
}
export class NoteVersion {
  @IsOptional() @IsString() grant?: string;
  @IsInt() @Min(1) version!: number;
}
export class EditNoteDto extends NoteDto {
  @IsOptional() @IsString() grant?: string;
  @IsInt() @Min(1) version!: number;
}
