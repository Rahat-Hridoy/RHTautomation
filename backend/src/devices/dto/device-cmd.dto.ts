import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';

export class DeviceCmdDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  ch?: number;

  @IsOptional()
  @IsBoolean()
  on?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1800)
  mute_s?: number;
}
