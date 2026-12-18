import { Body, Controller, Delete, Post, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator';
import { SupabaseAuthGuard } from '../auth/supabase-auth.guard';
import { AuthenticatedUser } from '../supabase/supabase.service';
import { RegisterPushTokenDto, UnregisterPushTokenDto } from './dto/register-push-token.dto';
import { PushService } from './push.service';

@Controller('push')
@UseGuards(SupabaseAuthGuard)
export class PushController {
  constructor(private readonly pushService: PushService) {}

  @Post('register')
  register(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterPushTokenDto) {
    return this.pushService.registerToken(user.id, dto);
  }

  @Delete('unregister')
  unregister(@CurrentUser() user: AuthenticatedUser, @Body() dto: UnregisterPushTokenDto) {
    return this.pushService.unregisterToken(user.id, dto.token);
  }
}
