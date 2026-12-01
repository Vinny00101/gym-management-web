import Joi from 'joi';
import type { PrismaClient } from '../generated/prisma/client.js';
import { Role, UserStatus } from '../generated/prisma/enums.js';

export type CreateAdminResult = 'created' | 'already-exists';

type AdminEnv = {
  ADMIN_NAME: string;
  ADMIN_EMAIL: string;
  ADMIN_PASSWORD: string;
};

// Mesmos limites do cadastro de equipe (CreateStaffDto).
const adminEnvSchema = Joi.object<AdminEnv>({
  ADMIN_NAME: Joi.string().trim().min(1).max(120).required(),
  // O login busca o e-mail em minúsculas; gravar diferente impediria o acesso.
  ADMIN_EMAIL: Joi.string().trim().lowercase().email().max(254).required(),
  ADMIN_PASSWORD: Joi.string().min(8).max(128).required(),
}).unknown(true);

function readAdminEnv(env: NodeJS.ProcessEnv): AdminEnv {
  const result = adminEnvSchema.validate(env, {
    abortEarly: false,
  });
  if (result.error) {
    // Só campo e regra: os valores recebidos (a senha) nunca vão para os logs.
    const fields = result.error.details.map(
      ({ path, type }) => `${path.join('.')} (${type})`,
    );
    throw new Error(`Dados do administrador inválidos: ${fields.join(', ')}`);
  }
  return result.value;
}

/**
 * Cria o primeiro administrador. Pode rodar em todo deploy: havendo qualquer
 * administrador, não altera nada nem exige as variáveis ADMIN_*.
 */
export async function createAdmin(
  prisma: Pick<PrismaClient, 'user'>,
  env: NodeJS.ProcessEnv,
  hashPassword: (password: string) => Promise<string>,
): Promise<CreateAdminResult> {
  const existingAdmin = await prisma.user.findFirst({
    where: { role: Role.admin },
    select: { id: true },
  });
  if (existingAdmin) {
    return 'already-exists';
  }

  const admin = readAdminEnv(env);
  const emailOwner = await prisma.user.findUnique({
    where: { email: admin.ADMIN_EMAIL },
    select: { id: true },
  });
  if (emailOwner) {
    throw new Error(
      'ADMIN_EMAIL pertence a um usuário que não é administrador; nada foi alterado.',
    );
  }

  await prisma.user.create({
    data: {
      name: admin.ADMIN_NAME,
      email: admin.ADMIN_EMAIL,
      passwordHash: await hashPassword(admin.ADMIN_PASSWORD),
      role: Role.admin,
      status: UserStatus.active,
    },
    select: { id: true },
  });
  return 'created';
}
