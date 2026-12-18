import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { GoogleController } from './google.controller.js';
import { GoogleAuthService } from './google.service.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { BetaInvitationsService } from './beta-invitations.service.js';
import { CaptchaService } from './captcha.service.js';
import { OtpService } from './otp.service.js';
import { PasswordService } from './password.service.js';
import { RateLimitService } from './rate-limit.service.js';
import { SessionService } from './session.service.js';
import { SpacesService } from './spaces.service.js';

@Module({
  controllers: [AuthController, GoogleController],
  providers: [
    AuthService,
    GoogleAuthService,
    AuthGuard,
    BetaInvitationsService,
    CaptchaService,
    OtpService,
    PasswordService,
    RateLimitService,
    SessionService,
    SpacesService,
  ],
  exports: [AuthGuard, SessionService, AuthService],
})
export class AuthModule {}
