import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateBkashConfigDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  username?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  password?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  appKey?: string;

  @IsOptional()
  @IsString()
  @MinLength(5)
  appSecret?: string;

  @IsOptional()
  @IsBoolean()
  sandbox?: boolean;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
