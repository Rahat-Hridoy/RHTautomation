import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class DeviceCfgDto {
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(1000)
  gas_threshold?: number;

  @IsOptional()
  @IsBoolean()
  gas_calibrate?: boolean;
}
