import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

/**
 * Nomes para os campos usados nos DTOs.
 * O fallback mantém o nome técnico, o que ajuda a identificar o campo.
 */
const FIELD_LABELS: Record<string, string> = {
  name: 'nome',
  email: 'e-mail',
  password: 'senha',
  role: 'papel',
  status: 'situação',
  page: 'página',
  pageSize: 'tamanho da página',
  limit: 'limite',
  memberId: 'membro',
  trainerId: 'instrutor',
  instructorId: 'instrutor',
  planId: 'plano',
  divisionId: 'divisão',
  exerciseId: 'exercício',
  from: 'data inicial',
  to: 'data final',
  type: 'tipo',
  order: 'ordem',
  sets: 'séries',
  repetitions: 'repetições',
  notes: 'observações',
  objective: 'objetivo',
  search: 'busca',
  divisions: 'divisões',
  exercises: 'exercícios',
};

function numberFrom(message: string): string | undefined {
  return message.match(/-?\d+(?:\.\d+)?/)?.[0];
}

/** Traduz o caminho técnico (divisions[0].name) para um nome legível. */
function displayField(path: string): string {
  return path
    .split('.')
    .map((segment) => {
      const match = /^([^[]+)(\[\d+\])?$/.exec(segment);
      if (!match) {
        return segment;
      }
      const [, key, index] = match;
      return `${FIELD_LABELS[key] ?? key}${index ?? ''}`;
    })
    .join('.');
}

function messageFor(
  constraint: string,
  field: string,
  originalMessage: string,
): string {
  const number = numberFrom(originalMessage);

  switch (constraint) {
    case 'isDefined':
    case 'isNotEmpty':
      return `O campo ${field} é obrigatório.`;
    case 'isString':
      return `O campo ${field} deve ser um texto.`;
    case 'isEmail':
      return `O campo ${field} deve ser um e-mail válido.`;
    case 'isInt':
      return `O campo ${field} deve ser um número inteiro.`;
    case 'isNumber':
      return `O campo ${field} deve ser um número.`;
    case 'isPositive':
      return `O campo ${field} deve ser um número positivo.`;
    case 'min':
      return number
        ? `O campo ${field} deve ser maior ou igual a ${number}.`
        : `O campo ${field} está abaixo do valor mínimo permitido.`;
    case 'max':
      return number
        ? `O campo ${field} deve ser menor ou igual a ${number}.`
        : `O campo ${field} está acima do valor máximo permitido.`;
    case 'minLength':
      return number
        ? `O campo ${field} deve ter pelo menos ${number} caracteres.`
        : `O campo ${field} é menor que o tamanho mínimo permitido.`;
    case 'maxLength':
      return number
        ? `O campo ${field} deve ter no máximo ${number} caracteres.`
        : `O campo ${field} excede o tamanho máximo permitido.`;
    case 'isIn':
    case 'isEnum':
      return `O campo ${field} deve ser um dos valores permitidos.`;
    case 'isDateString':
      return `O campo ${field} deve ser uma data válida.`;
    case 'matches':
      return `O campo ${field} está em um formato inválido.`;
    case 'isArray':
      return `O campo ${field} deve ser uma lista.`;
    case 'arrayMinSize':
      return number
        ? `O campo ${field} deve conter pelo menos ${number} item(ns).`
        : `O campo ${field} deve conter pelo menos um item.`;
    case 'arrayMaxSize':
      return number
        ? `O campo ${field} deve conter no máximo ${number} item(ns).`
        : `O campo ${field} excede a quantidade máxima de itens.`;
    case 'validateNested':
      return `O campo ${field} contém dados inválidos.`;
    case 'whitelistValidation':
      return `O campo ${field} não é permitido.`;
    case 'isBoolean':
      return `O campo ${field} deve ser verdadeiro ou falso.`;
    case 'isUUID':
      return `O campo ${field} deve ser um identificador válido.`;
    default:
      return `O campo ${field} é inválido.`;
  }
}

function flattenErrors(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((error) => {
    const isIndex = /^\d+$/.test(error.property);
    const path = parent
      ? isIndex
        ? `${parent}[${error.property}]`
        : `${parent}.${error.property}`
      : error.property;
    const field = displayField(path);

    const ownMessages = Object.entries(error.constraints ?? {}).map(
      ([constraint, originalMessage]) =>
        messageFor(constraint, field, originalMessage),
    );

    return [...ownMessages, ...flattenErrors(error.children ?? [], path)];
  });
}

/** Converte erros do class-validator em detalhes de validação em português. */
export function validationExceptionFactory(
  errors: ValidationError[],
): BadRequestException {
  const details = flattenErrors(errors);
  return new BadRequestException(
    details.length > 0 ? details : ['Requisição inválida.'],
  );
}
