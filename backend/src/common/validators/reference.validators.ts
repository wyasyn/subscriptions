import {
  registerDecorator,
  ValidationOptions,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  COUNTRY_BY_CODE,
  CURRENCY_CODES,
  TIMEZONE_IDS,
} from '@/modules/reference/reference.constants';

@ValidatorConstraint({ name: 'isSupportedCurrency', async: false })
class IsSupportedCurrencyConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && CURRENCY_CODES.has(value.toUpperCase());
  }

  defaultMessage(): string {
    return 'currency must be a supported ISO 4217 code';
  }
}

@ValidatorConstraint({ name: 'isSupportedTimezone', async: false })
class IsSupportedTimezoneConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && TIMEZONE_IDS.has(value);
  }

  defaultMessage(): string {
    return 'timezone must be a supported IANA timezone';
  }
}

@ValidatorConstraint({ name: 'isSupportedCountry', async: false })
class IsSupportedCountryConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return (
      typeof value === 'string' &&
      value.length === 2 &&
      COUNTRY_BY_CODE.has(value.toUpperCase())
    );
  }

  defaultMessage(): string {
    return 'country must be a supported ISO 3166-1 alpha-2 code';
  }
}

export function IsSupportedCurrency(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsSupportedCurrencyConstraint,
    });
  };
}

export function IsSupportedTimezone(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsSupportedTimezoneConstraint,
    });
  };
}

export function IsSupportedCountry(validationOptions?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      target: object.constructor,
      propertyName,
      options: validationOptions,
      constraints: [],
      validator: IsSupportedCountryConstraint,
    });
  };
}
