import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListWorkoutPlansQueryDto {
  @ApiPropertyOptional({
    example: 'peito',
    description: 'Trecho do nome ou do objetivo do plano.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @Transform(({ value }) => (value === '' ? 1 : value))
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @Transform(({ value }) => (value === '' ? 20 : value))
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize = 20;
}
