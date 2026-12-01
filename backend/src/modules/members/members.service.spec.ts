import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { createCache, type Cache } from 'cache-manager';
import { KeyvCacheableMemory } from 'cacheable';
import { Keyv } from 'keyv';
import { Role, UserStatus } from '../../generated/prisma/enums.js';
import { currentPlanKey } from '../../infra/cache/cache-keys.js';
import type { PrismaService } from '../../infra/database/prisma.service.js';
import type { PasswordService } from '../auth/password.service.js';
import { MembersService } from './members.service.js';

describe('MembersService (cache invalidation)', () => {
  const memberId = 10;
  const oldTrainerId = 2;
  const newTrainerId = 3;

  function makeMemoryCache(): Cache {
    return createCache({
      ttl: 60_000,
      stores: [
        new Keyv({ store: new KeyvCacheableMemory({ ttl: 60_000, lruSize: 100 }) }) as never,
      ],
    });
  }

  const prisma = {
    user: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  };
  const passwords = { hash: vi.fn() } as unknown as PasswordService;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('invalida membro, instrutor antigo e novo instrutor ao trocar responsável', async () => {
    const cache = makeMemoryCache();
    const service = new MembersService(
      prisma as unknown as PrismaService,
      passwords,
      cache,
    );

    const memberKey = currentPlanKey(memberId, Role.member, memberId);
    const oldTrainerKey = currentPlanKey(oldTrainerId, Role.trainer, memberId);
    const newTrainerKey = currentPlanKey(newTrainerId, Role.trainer, memberId);
    const untouchedKey = currentPlanKey(oldTrainerId, Role.trainer, 999);

    await cache.set(memberKey, { id: 100 });
    await cache.set(oldTrainerKey, { id: 100 });
    await cache.set(newTrainerKey, { id: 100 });
    await cache.set(untouchedKey, { id: 200 });

    prisma.user.findFirst
      .mockResolvedValueOnce({ id: memberId, instructorId: oldTrainerId })
      .mockResolvedValueOnce({
        id: newTrainerId,
        name: 'Novo Instrutor',
        email: 'novo@academia.com',
      });
    prisma.user.update.mockResolvedValue({
      id: memberId,
      name: 'Ana',
      email: 'ana@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructor: {
        id: newTrainerId,
        name: 'Novo Instrutor',
        email: 'novo@academia.com',
      },
    });

    await service.assignTrainer(memberId, { trainerId: newTrainerId });

    expect(await cache.get(memberKey)).toBeUndefined();
    expect(await cache.get(oldTrainerKey)).toBeUndefined();
    expect(await cache.get(newTrainerKey)).toBeUndefined();
    expect(await cache.get(untouchedKey)).toEqual({ id: 200 });
  });

  it('não invalida cache quando membro ou instrutor é inválido', async () => {
    const cache = makeMemoryCache();
    const delSpy = vi.spyOn(cache, 'del');
    const service = new MembersService(
      prisma as unknown as PrismaService,
      passwords,
      cache,
    );

    prisma.user.findFirst.mockResolvedValueOnce(null);
    await expect(
      service.assignTrainer(999, { trainerId: newTrainerId }),
    ).rejects.toBeInstanceOf(NotFoundException);

    prisma.user.findFirst
      .mockResolvedValueOnce({ id: memberId, instructorId: oldTrainerId })
      .mockResolvedValueOnce(null);
    await expect(
      service.assignTrainer(memberId, { trainerId: 888 }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);

    expect(delSpy).not.toHaveBeenCalled();
  });

  it('mantém assignTrainer funcionando mesmo quando Redis falha', async () => {
    const failingCache = {
      del: vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    } as unknown as Cache;
    const service = new MembersService(
      prisma as unknown as PrismaService,
      passwords,
      failingCache,
    );

    prisma.user.findFirst
      .mockResolvedValueOnce({ id: memberId, instructorId: oldTrainerId })
      .mockResolvedValueOnce({
        id: newTrainerId,
        name: 'Novo Instrutor',
        email: 'novo@academia.com',
      });
    prisma.user.update.mockResolvedValue({
      id: memberId,
      name: 'Ana',
      email: 'ana@academia.com',
      role: Role.member,
      status: UserStatus.active,
      instructor: {
        id: newTrainerId,
        name: 'Novo Instrutor',
        email: 'novo@academia.com',
      },
    });

    await expect(
      service.assignTrainer(memberId, { trainerId: newTrainerId }),
    ).resolves.toMatchObject({ id: memberId });
  });
});
