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
import type { AuthenticatedUser } from '../../shared/identity/auth.types.js';
import { CurrentUser } from '../../shared/identity/decorators/current-user.decorator.js';
import { Roles } from '../../shared/identity/decorators/roles.decorator.js';
import { FrequencyQueryDto } from './dto/frequency-query.dto.js';
import { FrequencyResponseDto } from './dto/frequency-response.dto.js';
import { InactiveMembersResponseDto } from './dto/inactive-members-response.dto.js';
import { ListInactiveMembersQueryDto } from './dto/list-inactive-members-query.dto.js';
import { PeakHoursQueryDto } from './dto/peak-hours-query.dto.js';
import { PeakHoursResponseDto } from './dto/peak-hours-response.dto.js';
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
  frequency(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: FrequencyQueryDto,
  ) {
    return this.reportsService.frequency(query, user);
  }

  @Get('peak-hours')
  @Roles(Role.admin)
  @ApiOperation({
    summary: 'Consultar horários de pico',
    description:
      'Acesso: admin. Totais por faixa de uma hora em America/Sao_Paulo, com os 24 buckets do dia.',
  })
  @ApiQuery({
    name: 'date',
    required: false,
    type: String,
    example: '2026-11-30',
    description:
      'Dia local (YYYY-MM-DD) em America/Sao_Paulo; sem date, usa o dia atual.',
  })
  @ApiOkResponse({
    description:
      'Dia consultado e 24 itens de hora/total; horas sem check-in têm total zero.',
    type: PeakHoursResponseDto,
  })
  @ApiBadRequestResponse({
    description: '400 BAD_REQUEST: data inválida.',
  })
  @ApiForbiddenResponse({
    description: '403 FORBIDDEN: apenas administradores.',
  })
  peakHours(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: PeakHoursQueryDto,
  ) {
    return this.reportsService.peakHours(query, user);
  }

  @Get('inactive-members')
  @Roles(Role.admin, Role.trainer)
  @ApiOperation({
    summary: 'Listar membros ativos sem frequência recente',
    description:
      'Acesso: admin (todos) ou trainer (apenas membros associados). Considera sem frequência quem não tem check-in há mais de 30 dias em America/Sao_Paulo.',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    type: Number,
    example: 1,
    description: 'Página (padrão 1).',
  })
  @ApiQuery({
    name: 'pageSize',
    required: false,
    type: Number,
    example: 20,
    description: 'Tamanho da página (padrão 20, máximo 100).',
  })
  @ApiOkResponse({
    description:
      'Membros ativos sem check-in nos últimos 30 dias, com o último check-in (nulo quando nunca houve).',
    type: InactiveMembersResponseDto,
  })
  @ApiForbiddenResponse({
    description: '403 FORBIDDEN: apenas admin e trainer.',
  })
  inactiveMembers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListInactiveMembersQueryDto,
  ) {
    return this.reportsService.inactiveMembers(user, query);
  }
}
