import {
  GOOGLE_INTENTS,
  type GoogleIntent,
  type GooglePending,
  googleLinkSchema,
  LOCALES,
  type Locale,
} from '@integris/shared';
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { ApiError } from '../common/api-error.js';
import { ApiZodBody, ZodBody } from '../common/zod-body.js';
import { Auth, type AuthContext, AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { GOOGLE_SIGNUP_COOKIE, GoogleAuthService } from './google.service.js';

const cookiesOf = (request: Request) => request.cookies as Record<string, string> | undefined;

const ipOf = (request: Request) => {
  if (!request.ip) throw new ApiError(HttpStatus.BAD_REQUEST, 'invalid_request');
  return request.ip;
};

const localeOf = (value: unknown): Locale =>
  (LOCALES as readonly unknown[]).includes(value) ? (value as Locale) : 'fr';

/**
 * Sign-in and sign-up with Google (GoogleAuthService). The browser goes to `start` by a plain
 * link (no Google script in the page), Google sends it back to `callback`, which answers with a
 * redirection to the page of the outcome. Not found while GOOGLE_CLIENT_ID is not set.
 */
@ApiTags('auth')
@Controller('auth/google')
export class GoogleController {
  private readonly logger = new Logger(GoogleController.name);

  constructor(
    private readonly google: GoogleAuthService,
    private readonly auth: AuthService,
  ) {}

  @Get('start')
  async start(
    @Query('intent') intent: string | undefined,
    @Query('locale') locale: string | undefined,
    @Req() request: Request,
    @Res() res: Response,
  ): Promise<void> {
    const chosen: GoogleIntent = (GOOGLE_INTENTS as readonly string[]).includes(intent ?? '')
      ? (intent as GoogleIntent)
      : 'login';
    const lang = localeOf(locale);
    if (!this.google.enabled) throw new ApiError(HttpStatus.NOT_FOUND, 'google_unavailable');
    try {
      res.redirect(HttpStatus.FOUND, await this.google.start(chosen, lang, res, ipOf(request)));
    } catch (error) {
      // Too many tries, or Google unreachable: back to the page, which says so.
      if (!(error instanceof Error)) throw error;
      if (!(error instanceof ApiError)) this.logger.error(`google start: ${error.message}`);
      res.redirect(HttpStatus.FOUND, `/${lang}/${chosen}#google=failed`);
    }
  }

  @Get('callback')
  async callback(
    @Query() query: Record<string, unknown>,
    @Req() request: Request,
    @Res() res: Response,
  ): Promise<void> {
    let target: string;
    try {
      target = await this.google.callback(query, cookiesOf(request), res, ipOf(request));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      // The error only (never the query: it holds the code and the state).
      if (!(error instanceof ApiError)) this.logger.error(`google callback: ${error.message}`);
      target = '/fr/login#google=failed';
    }
    res.redirect(HttpStatus.FOUND, target);
  }

  /** The name and address of the Google sign-up of this browser, to prefill the form. */
  @Get('pending')
  pending(@Req() request: Request): Promise<GooglePending> {
    return this.google.pending(cookiesOf(request)?.[GOOGLE_SIGNUP_COOKIE]);
  }

  /** "Ce n'est pas moi": forgets the Google sign-up of this browser, nothing is linked. */
  @Post('pending/clear')
  @HttpCode(204)
  async clearPending(
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.google.clearPending(cookiesOf(request)?.[GOOGLE_SIGNUP_COOKIE], res);
  }

  /** Starts linking a Google account to the signed-in account; needs a recent SMS code. */
  @Post('link')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiZodBody(googleLinkSchema)
  async link(
    @Auth() auth: AuthContext,
    @ZodBody(googleLinkSchema) body: z.infer<typeof googleLinkSchema>,
    @Req() request: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ url: string }> {
    return { url: await this.google.startLink(auth, body.locale, res, ipOf(request)) };
  }

  /** Unlinks the Google account; needs a recent SMS code. */
  @Post('unlink')
  @HttpCode(204)
  @UseGuards(AuthGuard)
  async unlink(@Auth() auth: AuthContext, @Req() request: Request): Promise<void> {
    await this.auth.setGoogle(auth, null, ipOf(request));
  }
}
