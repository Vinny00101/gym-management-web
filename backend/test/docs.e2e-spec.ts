import { Controller, Get, Module } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureHttp } from '../src/app/app.config.js';

@Controller('ping')
class PingController {
  @Get()
  ping(): string {
    return 'pong';
  }
}

@Module({ controllers: [PingController] })
class PingModule {}

describe('Documentação da API (e2e)', () => {
  let app: INestApplication<App>;

  async function start(nodeEnv: string) {
    vi.stubEnv('NODE_ENV', nodeEnv);
    const module = await Test.createTestingModule({
      imports: [PingModule],
    }).compile();
    app = module.createNestApplication();
    configureHttp(app);
    await app.init();
  }

  afterEach(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });

  const routes = ['/api/docs', '/api/docs-json', '/api/docs-yaml'];

  it.each(routes)('não expõe %s em produção', async (route) => {
    await start('production');
    const server = app.getHttpServer();
    await request(server).get(route).expect(404);
    // O restante da API e os headers do helmet continuam ativos.
    const ping = await request(server).get('/ping').expect(200);
    expect(ping.headers['x-content-type-options']).toBe('nosniff');
  });

  it.each(routes)('expõe %s em desenvolvimento', async (route) => {
    await start('development');
    await request(app.getHttpServer()).get(route).expect(200);
  });
});
