import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class DraftProductDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Prompt tidak boleh kosong' })
  @MinLength(3, { message: 'Prompt minimal 3 karakter' })
  @MaxLength(300, { message: 'Prompt maksimal 300 karakter' })
  prompt: string;
}
