import {
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Min,
} from 'class-validator';

export class CreateOrderDto {
  @IsNumber()
  @Min(1)
  amount!: number;

  @IsString()
  @Matches(/^01[0-9]{9}$/, {
    message: 'customerPhone must be a valid Bangladesh mobile number',
  })
  customerPhone!: string;

  @IsOptional()
  @IsString()
  invoiceNumber?: string;

  /** Customer redirect after payment (e.g. Shopin payment return page) */
  @IsOptional()
  @IsUrl({ require_tld: false })
  returnUrl?: string;
}
