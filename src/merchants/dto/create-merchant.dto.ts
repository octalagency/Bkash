import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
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

  @IsOptional()
  @IsString()
  merchantNumber?: string;

  @IsString()
  @MinLength(3)
  username!: string;

  @IsString()
  @MinLength(3)
  password!: string;

  @IsString()
  @MinLength(5)
  appKey!: string;

  @IsString()
  @MinLength(5)
  appSecret!: string;

  @IsOptional()
  @IsBoolean()
  sandbox?: boolean;
}
