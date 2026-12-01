import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { hashPassword } from '../modules/auth/password.crypto.js';
import { createAdmin } from './create-admin.core.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL é obrigatória');
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

try {
  const result = await createAdmin(prisma, process.env, hashPassword);
  console.info(
    result === 'created'
      ? 'Administrador criado.'
      : 'Já existe um administrador; nada foi alterado.',
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
