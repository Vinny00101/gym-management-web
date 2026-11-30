import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, Matches } from 'class-validator';

export class PeakHoursQueryDto {
  @ApiPropertyOptional({
    example: '2026-11-30',
    format: 'date',
    description:
      'Dia local (YYYY-MM-DD) em America/Sao_Paulo; sem date, usa o dia atual.',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  date?: string;
}
