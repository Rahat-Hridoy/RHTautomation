import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  public readonly admin: SupabaseClient;

  constructor(private readonly config: ConfigService) {
    const url = this.config.getOrThrow<string>('SUPABASE_URL');
    const serviceKey = this.config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY');

    this.admin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  /**
   * Verifies a Supabase user access JWT via Supabase Auth API so both
   * legacy HS256 and asymmetric ECC JWT signing keys work seamlessly.
   */
  async verifyAccessToken(token: string): Promise<AuthenticatedUser | null> {
    const { data, error } = await this.admin.auth.getUser(token);
    if (error || !data?.user) {
      if (error) {
        this.logger.debug(`Token verification failed: ${error.message}`);
      }
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email ?? undefined,
    };
  }
}
