import { ValidateBy } from 'class-validator';

// Kick chat has no user-configurable settings. The discriminator is the
// only supported field. An undecorated DTO fails unknown-value validation.
export class KickDto {
  @ValidateBy({
    name: 'kickSettings',
    validator: {
      validate: (value, args) =>
        value === 'kick' &&
        !!args &&
        Object.keys(args.object).every((key) => key === '__type'),
      defaultMessage: () => 'Only the kick provider discriminator is allowed',
    },
  })
  __type: 'kick' = 'kick';
}
