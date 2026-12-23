import { IsString, MaxLength } from 'class-validator';
export class CategoryDto {
  @IsString() @MaxLength(40) name!: string;
}
