import { ApiProperty } from '@nestjs/swagger';

export class FrequencyPeriodResponseDto {
  @ApiProperty({
    example: '2026-11-01',
    description: 'Dia (YYYY-MM-DD) ou mês (YYYY-MM) em America/Sao_Paulo.',
  })
  period: string;

  @ApiProperty({ example: 12 })
  total: number;
}

export class FrequencyResponseDto {
  @ApiProperty({ type: [FrequencyPeriodResponseDto] })
  daily: FrequencyPeriodResponseDto[];

  @ApiProperty({ type: [FrequencyPeriodResponseDto] })
  monthly: FrequencyPeriodResponseDto[];
}
