import {
  IsEmail,
  IsNotEmpty,
  IsString,
  Matches,
  MinLength,
} from 'class-validator';

export class CreateMerchantDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsString()
  @Matches(/^[a-z0-9-]+$/, {
    message: 'slug must be lowercase letters, numbers, and hyphens',
  })
  slug!: string;

  @IsEmail()
  loginEmail!: string;

  @IsString()
  @MinLength(6)
  loginPassword!: string;

  @IsString()
  @Matches(/^01[0-9]{9}$/, {
    message: 'merchantNumber must be a valid Bangladesh mobile number',
  })
  merchantNumber!: string;

  @IsString()
  @MinLength(3)
  portalUsername!: string;

  @IsString()
  @MinLength(3)
  portalPassword!: string;
}
