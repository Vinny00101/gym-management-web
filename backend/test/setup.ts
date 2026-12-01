import { ConsoleLogger } from '@nestjs/common';

// Alguns testes exercitam caminhos de erro de propósito (filtro de exceções e
// health check com banco indisponível). O ConsoleLogger imprime esses erros
// mesmo quando a asserção passa, poluindo a saída. Silencia apenas nos testes;
// o comportamento de logging em produção permanece intacto.
for (const level of ['error', 'warn', 'log', 'debug', 'verbose', 'fatal'] as const) {
  vi.spyOn(ConsoleLogger.prototype, level).mockImplementation(() => undefined);
}

// O ConfigModule valida o ambiente assim que é importado. Valores fictícios
// permitem rodar os testes sem .env (clone novo e CI); variáveis já definidas
// no processo são mantidas.
const testEnv: Record<string, string> = {
  DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
  JWT_SECRET: 'segredo-ficticio-usado-somente-nos-testes',
  JWT_EXPIRES_IN: '15m',
  REFRESH_TOKEN_EXPIRES_IN: '7d',
  ADMIN_NAME: 'Administrador',
  ADMIN_EMAIL: 'admin@example.com',
  ADMIN_PASSWORD: 'senha-ficticia',
};
for (const [key, value] of Object.entries(testEnv)) {
  process.env[key] ??= value;
}
