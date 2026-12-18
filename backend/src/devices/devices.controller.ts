import {
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { AuthenticatedUser } from '../supabase/supabase.service';
import { DevicesService } from './devices.service';
import { ClaimDeviceDto } from './dto/claim-device.dto';
import { DeviceCfgDto } from './dto/device-cfg.dto';
import { DeviceCmdDto } from './dto/device-cmd.dto';
import { UpdateChannelDto, UpdateDeviceDto } from './dto/update-device.dto';

@Controller('devices')
@UseGuards(SupabaseAuthGuard)
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post('claim')
  claim(@CurrentUser() user: AuthenticatedUser, @Body() dto: ClaimDeviceDto) {
    return this.devicesService.claimDevice(user.id, dto);
  }

  @Post(':deviceId/unclaim')
  unclaim(@CurrentUser() user: AuthenticatedUser, @Param('deviceId') deviceId: string) {
    return this.devicesService.unclaimDevice(user.id, deviceId);
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.devicesService.listOwnedDevices(user.id);
  }

  @Get(':deviceId')
  getOne(@CurrentUser() user: AuthenticatedUser, @Param('deviceId') deviceId: string) {
    return this.devicesService.getOwnedDevice(user.id, deviceId);
  }

  @Patch(':deviceId')
  rename(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Body() dto: UpdateDeviceDto,
  ) {
    return this.devicesService.renameDevice(user.id, deviceId, dto.name);
  }

  @Patch(':deviceId/channels/:channel')
  renameChannel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Param('channel', ParseIntPipe) channel: number,
    @Body() dto: UpdateChannelDto,
  ) {
    return this.devicesService.renameChannel(user.id, deviceId, channel, dto.label);
  }

  @Post(':deviceId/cmd')
  sendCmd(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Body() dto: DeviceCmdDto,
  ) {
    return this.devicesService.sendCommand(user.id, deviceId, dto);
  }

  @Post(':deviceId/cfg')
  sendCfg(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Body() dto: DeviceCfgDto,
  ) {
    return this.devicesService.sendConfig(user.id, deviceId, dto);
  }

  @Get(':deviceId/events')
  listEvents(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.devicesService.listEvents(user.id, deviceId, limit);
  }

  @Get(':deviceId/telemetry')
  listTelemetry(
    @CurrentUser() user: AuthenticatedUser,
    @Param('deviceId') deviceId: string,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.devicesService.listTelemetry(user.id, deviceId, limit);
  }
}
