import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const CreateProductSchema = z.object({
  range: z
    .string()
    .optional()
    .transform(val => (val ? JSON.parse(val) : [0, 9]))
    .pipe(z.array(z.number()).length(2)),

  sort: z
    .string()
    .optional()
    .transform(val => (val ? JSON.parse(val) : ['id', 'ASC']))
    .pipe(z.tuple([z.string(), z.enum(['ASC', 'DESC'])])),

  filter: z
    .string()
    .optional()
    .transform(val => (val ? JSON.parse(val) : {}))
    .pipe(z.record(z.string(), z.unknown())),
});

export class CreateProductDto extends createZodDto(CreateProductSchema) {}