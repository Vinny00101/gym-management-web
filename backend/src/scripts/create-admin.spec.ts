import type { PrismaClient } from '../generated/prisma/client.js';
import { createAdmin } from './create-admin.core.js';

const env = {
  ADMIN_NAME: ' Administrador ',
  ADMIN_EMAIL: ' Admin@Example.com ',
  ADMIN_PASSWORD: 'senha-segura',
};

describe('createAdmin', () => {
  const user = { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn() };
  const prisma = { user } as unknown as Pick<PrismaClient, 'user'>;
  const hash = vi.fn();
  const run = (values: NodeJS.ProcessEnv = env) =>
    createAdmin(prisma, values, hash);

  beforeEach(() => {
    vi.resetAllMocks();
    user.findFirst.mockResolvedValue(null);
    user.findUnique.mockResolvedValue(null);
    hash.mockResolvedValue('hash-da-senha');
  });

  it('cria o administrador com e-mail normalizado e senha em hash', async () => {
    await expect(run()).resolves.toBe('created');

    expect(hash).toHaveBeenCalledWith('senha-segura');
    expect(user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          name: 'Administrador',
          email: 'admin@example.com',
          passwordHash: 'hash-da-senha',
          role: 'admin',
          status: 'active',
        },
      }),
    );
  });

  it('não altera nada nem exige ADMIN_* quando já existe um administrador', async () => {
    user.findFirst.mockResolvedValue({ id: 1 });

    await expect(run({})).resolves.toBe('already-exists');
    expect(user.create).not.toHaveBeenCalled();
  });

  it('recusa e-mail de um usuário que não é administrador', async () => {
    user.findUnique.mockResolvedValue({ id: 2 });

    await expect(run()).rejects.toThrow('não é administrador');
    expect(user.create).not.toHaveBeenCalled();
  });

  it.each([
    ['nome vazio', { ADMIN_NAME: ' ' }, 'ADMIN_NAME'],
    ['e-mail inválido', { ADMIN_EMAIL: 'invalido' }, 'ADMIN_EMAIL'],
    ['senha ausente', { ADMIN_PASSWORD: undefined }, 'ADMIN_PASSWORD'],
  ])('recusa %s', async (_caso, values, field) => {
    await expect(run({ ...env, ...values })).rejects.toThrow(field);
    expect(user.create).not.toHaveBeenCalled();
  });

  it('recusa senha curta sem expor o valor no erro', async () => {
    const error = await run({ ...env, ADMIN_PASSWORD: 'abc123' }).catch(
      (reason: Error) => reason,
    );

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain('ADMIN_PASSWORD');
    expect((error as Error).message).not.toContain('abc123');
  });
});
