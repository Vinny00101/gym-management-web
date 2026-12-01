import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { currentPlanInvalidationKeys } from '../../infra/cache/cache-keys.js';
import { safeCacheDel } from '../../infra/cache/cache-ops.js';
import type { AuthenticatedUser } from '../../shared/identity/auth.types.js';
import type { AssignTrainerDto } from './dto/assign-trainer.dto.js';
import type { CreateMemberDto } from './dto/create-member.dto.js';
import type { ListMembersDto } from './dto/list-members.dto.js';
import type { UpdateMemberStatusDto } from './dto/update-member-status.dto.js';
import type { UpdateMemberDto } from './dto/update-member.dto.js';
import { Role, UserStatus } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../infra/database/prisma.service.js';
import { PasswordService } from '../auth/password.service.js';

export type MemberResponse = {
  id: number;
  name: string;
  email: string;
  role: Role;
  status: UserStatus;
  instructor?: { id: number; name: string; email: string } | null;
};

export type MemberListResponse = {
  data: MemberResponse[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cache?: Cache,
  ) {}

  async create(body: CreateMemberDto): Promise<MemberResponse> {
    const email = body.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('Já existe um usuário com este e-mail.');
    }

    const passwordHash = await this.passwords.hash(body.password);
    return this.prisma.user.create({
      data: {
        name: body.name.trim(),
        email,
        passwordHash,
        role: Role.member,
        status: UserStatus.active,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
      },
    });
  }

  async findAll(
    currentUser: AuthenticatedUser,
    query: ListMembersDto,
  ): Promise<MemberListResponse> {
    const where = {
      role: Role.member,
      ...(query.status ? { status: query.status } : {}),
      ...(currentUser.role === Role.trainer
        ? { instructorId: currentUser.id }
        : {}),
    };

    const [data, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        orderBy: { id: 'asc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
        },
      }),
      this.prisma.user.count({ where }),
    ]);

    return {
      data,
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  async findOne(
    currentUser: AuthenticatedUser,
    memberId: number,
  ): Promise<MemberResponse> {
    const member = await this.prisma.user.findFirst({
      where: { id: memberId, role: Role.member },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        instructorId: true,
      },
    });

    if (
      !member ||
      (currentUser.role === Role.trainer &&
        member.instructorId !== currentUser.id)
    ) {
      throw new NotFoundException('Membro não encontrado.');
    }

    const { instructorId: _instructorId, ...response } = member;
    return response;
  }

  async update(
    memberId: number,
    body: UpdateMemberDto,
  ): Promise<MemberResponse> {
    await this.assertMemberExists(memberId);

    if (body.email) {
      const email = body.email.trim().toLowerCase();
      const existing = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (existing && existing.id !== memberId) {
        throw new ConflictException('Já existe um usuário com este e-mail.');
      }
    }

    return this.prisma.user.update({
      where: { id: memberId },
      data: {
        ...(body.name ? { name: body.name.trim() } : {}),
        ...(body.email ? { email: body.email.trim().toLowerCase() } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
      },
    });
  }

  async updateStatus(
    memberId: number,
    body: UpdateMemberStatusDto,
  ): Promise<MemberResponse> {
    await this.assertMemberExists(memberId);
    return this.prisma.user.update({
      where: { id: memberId },
      data: { status: body.status },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
      },
    });
  }

  async assignTrainer(memberId: number, body: AssignTrainerDto) {
    const member = await this.assertMemberExists(memberId);

    const trainer = await this.prisma.user.findFirst({
      where: { id: body.trainerId, role: Role.trainer },
      select: { id: true, name: true, email: true },
    });
    if (!trainer) {
      throw new UnprocessableEntityException(
        'O instrutor informado não existe ou não possui o papel de instrutor.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: memberId },
      data: { instructorId: trainer.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        instructor: {
          select: { id: true, name: true, email: true },
        },
      },
    });

    await safeCacheDel(
      this.cache,
      currentPlanInvalidationKeys(memberId, [member.instructorId, trainer.id]),
      this.logger,
    );

    return updated;
  }

  async getProfile(
    currentUser: AuthenticatedUser,
  ): Promise<MemberResponse> {
    const member = await this.prisma.user.findFirst({
      where: { id: currentUser.id, role: Role.member },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        instructor: {
          select: { id: true, name: true, email: true },
        },
      },
    });
    if (!member) {
      throw new NotFoundException('Membro não encontrado.');
    }
    return member;
  }

  private async assertMemberExists(
    memberId: number,
  ): Promise<{ id: number; instructorId: number | null }> {
    const member = await this.prisma.user.findFirst({
      where: { id: memberId, role: Role.member },
      select: { id: true, instructorId: true },
    });
    if (!member) {
      throw new NotFoundException('Membro não encontrado.');
    }
    return member;
  }
}
