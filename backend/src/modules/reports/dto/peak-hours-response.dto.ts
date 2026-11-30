import { ApiProperty } from '@nestjs/swagger';

export class PeakHourResponseDto {
  @ApiProperty({
    example: 0,
    minimum: 0,
    maximum: 23,
    description: 'Hora local em America/Sao_Paulo.',
  })
  hour: number;

  @ApiProperty({ example: 0, description: 'Check-ins na faixa de uma hora.' })
  total: number;
}

export class PeakHoursResponseDto {
  @ApiProperty({
    example: '2026-11-30',
    description: 'Dia local consultado (YYYY-MM-DD).',
  })
  date: string;

  @ApiProperty({
    type: [PeakHourResponseDto],
    description:
      'Sempre 24 itens, de 0 a 23; horas sem check-in aparecem com total zero.',
  })
  hours: PeakHourResponseDto[];
}
