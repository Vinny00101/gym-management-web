import { ApiProperty } from '@nestjs/swagger';

export class InactiveMemberResponseDto {
  @ApiProperty({ example: 7 })
  id: number;

  @ApiProperty({ example: 'Maria Silva' })
  name: string;

  @ApiProperty({ example: 'maria@example.com' })
  email: string;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-10-01T12:00:00.000Z',
    description: 'Último check-in do membro; nulo quando nunca houve.',
  })
  lastCheckIn: Date | null;
}

export class InactiveMembersResponseDto {
  @ApiProperty({ type: [InactiveMemberResponseDto] })
  items: InactiveMemberResponseDto[];

  @ApiProperty({ example: 1 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  pageSize: number;
}
