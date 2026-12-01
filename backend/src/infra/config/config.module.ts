import { Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import Joi from 'joi';
import { resolve } from 'node:path';

/**
 * Schema compartilhado por todas as formas de inicializar a aplicação.
 *
 * `REDIS_URL` é opcional no schema porque os testes e2e usam store em memória;
 * a obrigatoriedade fora de `NODE_ENV=test` é verificada por `infra/cache`.
 */
export const envValidationSchema = Joi.object({
  PORT: Joi.number().port().default(3000),
  DATABASE_URL: Joi.string().required().messages({
    'any.required': 'DATABASE_URL é obrigatória',
    'string.empty': 'DATABASE_URL é obrigatória',
  }),
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'production')
    .default('development'),
  REDIS_URL: Joi.string().uri({ scheme: ['redis', 'rediss'] }).messages({
    'string.uri': 'REDIS_URL deve ser uma URL redis:// ou rediss://',
    'string.empty': 'REDIS_URL não pode ser vazia',
  }),
  CACHE_TTL: Joi.number().integer().positive().default(300_000),
  CACHE_TTL_WORKOUT_PLAN: Joi.number().integer().positive().default(60_000),
  CACHE_TTL_INDICATORS: Joi.number().integer().positive().default(300_000),
  JWT_SECRET: Joi.string().required().messages({
    'any.required': 'JWT_SECRET é obrigatório',
    'string.empty': 'JWT_SECRET é obrigatório',
  }),
  JWT_EXPIRES_IN: Joi.string().valid('15m').required().messages({
    'any.required': 'JWT_EXPIRES_IN é obrigatório',
    'string.empty': 'JWT_EXPIRES_IN é obrigatório',
    'any.only': 'JWT_EXPIRES_IN deve ser 15m',
  }),
  REFRESH_TOKEN_EXPIRES_IN: Joi.string()
    .pattern(/^\d+[smhd]$/)
    .required()
    .messages({
      'any.required': 'REFRESH_TOKEN_EXPIRES_IN é obrigatório',
      'string.empty': 'REFRESH_TOKEN_EXPIRES_IN é obrigatório',
      'string.pattern.base':
        'REFRESH_TOKEN_EXPIRES_IN deve ter o formato 7d ou 60m',
    }),
  ADMIN_EMAIL: Joi.string().email().required().messages({
    'any.required': 'ADMIN_EMAIL é obrigatório',
    'string.empty': 'ADMIN_EMAIL é obrigatório',
    'string.email': 'ADMIN_EMAIL deve ser um e-mail válido',
  }),
  ADMIN_NAME: Joi.string().required().messages({
    'any.required': 'ADMIN_NAME é obrigatório',
    'string.empty': 'ADMIN_NAME é obrigatório',
  }),
  ADMIN_PASSWORD: Joi.string().required().messages({
    'any.required': 'ADMIN_PASSWORD é obrigatório',
    'string.empty': 'ADMIN_PASSWORD é obrigatório',
  }),
});

@Module({
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(process.cwd(), '../.env'),
        resolve(process.cwd(), '.env'),
      ],
      validationSchema: envValidationSchema,
      validationOptions: {
        allowUnknown: true,
        abortEarly: false,
      } as any,
    }),
  ],
})
export class AppConfigModule {}
