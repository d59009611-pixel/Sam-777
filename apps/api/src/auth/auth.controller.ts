import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { LoginInput, loginSchema, RegisterInput, registerSchema } from '@sam777/shared';
import { env } from '../config/env';
import { AuthUser, ClientIp, CurrentUser, Public, RateLimit } from '../common/decorators';
import { ApiZodBody, ZodPipe } from '../common/zod';
import { AuthService } from './auth.service';
import { TokensService } from './tokens.service';
import { assertCsrf, clearAuthCookies, RT_COOKIE, setAuthCookies } from './cookies';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly tokens: TokensService) {}

  @Public()
  @Post('register')
  @RateLimit({ name: 'register-ip', limit: () => env().RL_REGISTER_IP_PER_HOUR, windowSec: 3600, by: 'ip' })
  @ApiZodBody(registerSchema)
  async register(@Body(new ZodPipe(registerSchema)) dto: RegisterInput, @ClientIp() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.register(dto, { ip, ua: req.headers['user-agent'] });
    setAuthCookies(res, r.refreshRaw);
    return { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @RateLimit({ name: 'login-ip', limit: () => env().RL_LOGIN_IP_PER_15MIN, windowSec: 900, by: 'ip' })
  @ApiZodBody(loginSchema)
  async login(@Body(new ZodPipe(loginSchema)) dto: LoginInput, @ClientIp() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const r = await this.auth.login(dto, { ip, ua: req.headers['user-agent'] });
    setAuthCookies(res, r.refreshRaw);
    return { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiCookieAuth(RT_COOKIE)
  @ApiHeader({ name: 'X-CSRF-Token', required: true })
  @RateLimit({ name: 'refresh-ip', limit: () => env().RL_REFRESH_IP_PER_MIN, windowSec: 60, by: 'ip' })
  async refresh(@ClientIp() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    assertCsrf(req);
    try {
      const r = await this.auth.refresh(req.cookies?.[RT_COOKIE], { ip, ua: req.headers['user-agent'] });
      setAuthCookies(res, r.refreshRaw);
      return { accessToken: r.accessToken, expiresIn: r.expiresIn, user: r.user };
    } catch (e) {
      clearAuthCookies(res);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiHeader({ name: 'X-CSRF-Token', required: true })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    assertCsrf(req);
    await this.tokens.revokeByRaw(req.cookies?.[RT_COOKIE]);
    clearAuthCookies(res);
  }

  @Get('me')
  @ApiBearerAuth()
  me(@CurrentUser() user: AuthUser) {
    return this.auth.toPublic(user);
  }
}
