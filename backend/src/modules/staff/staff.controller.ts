import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../shared/identity/decorators/roles.decorator.js';
import { CreateStaffDto } from './dto/create-staff.dto.js';
import { Role } from '../../generated/prisma/enums.js';
import { StaffResponse, StaffService } from './staff.service.js';

@ApiTags('staff')
@Controller('staff')
export class StaffController {
  constructor(private readonly staffService: StaffService) {}

  @Get()
  @Roles(Role.admin)
  @ApiOkResponse({ description: 'Lista de usuários da equipe.' })
  findAll(): Promise<StaffResponse[]> {
    return this.staffService.findAll();
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Roles(Role.admin)
  @ApiCreatedResponse({ description: 'Usuário administrativo criado.' })
  create(@Body() body: CreateStaffDto): Promise<StaffResponse> {
    return this.staffService.create(body);
  }
}
