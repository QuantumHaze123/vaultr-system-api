import { IsString, IsEmail, MaxLength, Matches, ValidateIf } from 'class-validator';
export class UpdateProfileDto {
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(60)
  @Matches(/^[^\u0000-\u001f\u007f]*$/, { message: 'Use a single line for your name.' })
  displayName?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  currentPassword?: string;

  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(70000)
  @Matches(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/, {
    message: 'Choose a valid profile image.',
  })
  avatar?: string | null;
}
