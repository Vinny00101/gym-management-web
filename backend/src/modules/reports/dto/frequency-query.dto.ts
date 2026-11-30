import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, Matches } from 'class-validator';

export class FrequencyQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-01',
    format: 'date',
    description:
      'Data inicial local (inclusive), no formato YYYY-MM-DD em America/Sao_Paulo.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({
    example: '2026-11-30',
    format: 'date',
    description:
      'Data final local (inclusive), no formato YYYY-MM-DD em America/Sao_Paulo.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;
}
