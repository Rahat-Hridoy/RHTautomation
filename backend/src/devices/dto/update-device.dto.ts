import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class UpdateDeviceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  name!: string;
}

export class UpdateChannelDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  label!: string;
}
