import { BadRequestException, Injectable, ParseIntPipe } from '@nestjs/common';

@Injectable()
export class ParseIntParamPipe extends ParseIntPipe {
  constructor() {
    super({
      exceptionFactory: () =>
        new BadRequestException(
          'O parâmetro deve ser um número inteiro válido.',
        ),
    });
  }
}
