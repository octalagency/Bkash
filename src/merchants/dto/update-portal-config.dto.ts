import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdatePortalConfigDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  portalUsername?: string;

  @IsOptional()
  @IsString()
  @MinLength(3)
  portalPassword?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}
