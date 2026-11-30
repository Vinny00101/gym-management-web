import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '../../generated/prisma/enums.js';
import { Roles } from '../../shared/identity/decorators/roles.decorator.js';
import { FrequencyQueryDto } from './dto/frequency-query.dto.js';
import { FrequencyResponseDto } from './dto/frequency-response.dto.js';
import { ReportsService } from './reports.service.js';

@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('frequency')
  @Roles(Role.admin)
  @ApiOperation({
    summary: 'Consultar frequência diária e mensal',
    description:
      'Acesso: admin. Totais agregados no banco, sem expor check-ins individuais.',
  })
  @ApiQuery({
    name: 'from',
    required: false,
    type: String,
    example: '2026-11-01',
    description:
      'Data inicial inclusiva no formato YYYY-MM-DD em America/Sao_Paulo.',
  })
  @ApiQuery({
    name: 'to',
    required: false,
    type: String,
    example: '2026-11-30',
    description:
      'Data final inclusiva no formato YYYY-MM-DD em America/Sao_Paulo.',
  })
  @ApiOkResponse({
    description:
      'Totais por dia e por mês; sem período, considera os últimos 30 dias locais, incluindo hoje.',
    type: FrequencyResponseDto,
  })
  @ApiBadRequestResponse({
    description: '400 BAD_REQUEST: data inválida ou intervalo invertido.',
  })
  @ApiForbiddenResponse({
    description: '403 FORBIDDEN: apenas administradores.',
  })
  frequency(@Query() query: FrequencyQueryDto) {
    return this.reportsService.frequency(query);
  }
}
