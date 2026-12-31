import {
  type GoogleIntent,
  type GoogleOutcome,
  type GooglePending,
  type Locale,
  SESSION_COOKIE,
} from '@integris/shared';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import * as oidc from 'openid-client';
import { ApiError } from '../common/api-error.js';
import { consumeLimit } from '../common/rate-limit.js';
import { ApiConfig } from '../config/api-config.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import type { AuthContext } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { BetaInvitationsService } from './beta-invitations.service.js';
import { googleAudit, type GoogleIdentity } from './google-identity.js';
import { sha256 } from './keys.js';
import { SessionService } from './session.service.js';

/** Cookie tying the return from Google to the browser that left for it (login CSRF). */
export const GOOGLE_FLOW_COOKIE = '__Host-google-flow';
/** Cookie of a Google sign-up to complete in this browser (number, code, invitation). */
export const GOOGLE_SIGNUP_COOKIE = '__Host-google-signup';

/** Time to come back from Google, and to complete a sign-up started with Google. */
const FLOW_SECONDS = 600;
const SIGNUP_SECONDS = 600;
const HOUR = 3600;

const flowKey = (state: string) => `google:flow:${sha256(state)}`;
const pendingKey = (token: string) => `google:pending:${sha256(token)}`;
const random = () => randomBytes(32).toString('base64url');

/** What is kept, server side, between the redirection to Google and its return. */
interface Flow {
  intent: GoogleIntent | 'link';
  locale: Locale;
  verifier: string;
  nonce: string;
  // Hash of the cookie value given to the browser that left.
  binding: string;
  // Linking: the account and the session that asked for it.
  userId?: string;
  sessionKey?: string;
}

/** The Google identity of a sign-up to complete, kept until the account exists. */
interface Pending extends GoogleIdentity {
  firstName: string;
  lastName: string;
}

const same = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * Sign-in and sign-up with Google (OpenID Connect, decision of 18 December 2026): the
 * "authorization code" flow with PKCE, state and nonce, the code exchanged here only, and the ID
 * token fully checked by openid-client (signature with Google's published keys, issuer,
 * audience, expiry, nonce). The account is found by the token's subject ("sub"), never by its
 * address; linking an existing account is done from "Mon compte" only, after an SMS code. Out of
 * the closed beta, a sign-in with a Google account linked to no account goes on as a sign-up
 * (decision of 31 December 2026).
 */
@Injectable()
export class GoogleAuthService {
  private readonly logger = new Logger(GoogleAuthService.name);
  private configuration: Promise<oidc.Configuration> | null = null;

  constructor(
    private readonly config: ApiConfig,
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly auth: AuthService,
    private readonly beta: BetaInvitationsService,
  ) {}

  get enabled(): boolean {
    const env = this.config.env;
    return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  }

  /** The exact redirect URI registered at Google (Google Cloud Console). */
  get redirectUri(): string {
    return new URL('/api/auth/google/callback', this.config.env.PUBLIC_WEB_URL).href;
  }

  private requireEnabled(): void {
    if (!this.enabled) throw new ApiError(HttpStatus.NOT_FOUND, 'google_unavailable');
  }

  /** The provider's metadata and keys, read once (discovery); read again after a failure. */
  private client(): Promise<oidc.Configuration> {
    const env = this.config.env;
    this.configuration ??= oidc
      .discovery(
        new URL(env.GOOGLE_ISSUER),
        env.GOOGLE_CLIENT_ID!,
        { client_secret: env.GOOGLE_CLIENT_SECRET! },
        oidc.ClientSecretPost(env.GOOGLE_CLIENT_SECRET!),
        // The fake provider of the e2e tests answers over HTTP, on latex-dev only (env.ts refuses
        // another issuer than Google in production).
        env.GOOGLE_ISSUER.startsWith('http://') && env.NODE_ENV !== 'production'
          ? { execute: [oidc.allowInsecureRequests] }
          : undefined,
      )
      .then((configuration) => {
        // The ID token's signature is checked too (Google's keys), not only its claims.
        oidc.enableNonRepudiationChecks(configuration);
        return configuration;
      })
      .catch((error: unknown) => {
        this.configuration = null;
        throw error;
      });
    return this.configuration;
  }

  /** Redirections to Google, and returns from it (counted once their state is known). */
  private async limit(kind: 'start' | 'callback', ip: string): Promise<void> {
    await consumeLimit(
      this.redis.client,
      `rl:google:ip:${kind}:${ip}`,
      this.config.env.GOOGLE_PER_IP_HOUR,
      HOUR,
    );
  }

  private cookie(res: Response, name: string, value: string, seconds: number): void {
    res.cookie(name, value, { ...this.sessions.cookieOptions(), maxAge: seconds * 1000 });
  }

  /**
   * The address of Google's consent page for a sign-in, a sign-up or a link (the account and the
   * session that asked for it), and the cookie that ties the return to this browser.
   */
  async start(
    intent: Flow['intent'],
    locale: Locale,
    res: Response,
    ip: string,
    link?: { userId: string; sessionKey: string },
  ): Promise<string> {
    this.requireEnabled();
    await this.limit('start', ip);
    const configuration = await this.client();
    const state = random();
    const nonce = random();
    const verifier = oidc.randomPKCECodeVerifier();
    const binding = random();
    const flow: Flow = {
      intent,
      locale,
      verifier,
      nonce,
      binding: sha256(binding),
      ...(link ?? {}),
    };
    await this.redis.client.set(flowKey(state), JSON.stringify(flow), 'EX', FLOW_SECONDS);
    this.cookie(res, GOOGLE_FLOW_COOKIE, binding, FLOW_SECONDS);
    return oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: this.redirectUri,
      scope: 'openid email profile',
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      nonce,
      prompt: 'select_account',
    }).href;
  }

  /**
   * The return from Google: checks the flow, exchanges the code and checks the ID token, then
   * signs in, keeps a sign-up to complete, or links. Answers the page to open (with `#google=`
   * telling the outcome when it is not a plain sign-in).
   */
  async callback(
    query: Record<string, unknown>,
    cookies: Record<string, string> | undefined,
    res: Response,
    ip: string,
  ): Promise<string> {
    this.requireEnabled();
    const state = typeof query.state === 'string' ? query.state : '';
    const raw = state ? await this.redis.client.getdel(flowKey(state)) : null;
    res.clearCookie(GOOGLE_FLOW_COOKIE, this.sessions.cookieOptions());
    if (!raw) return this.outcome('fr', 'login', 'failed');
    await this.limit('callback', ip);
    const flow = JSON.parse(raw) as Flow;
    const binding = cookies?.[GOOGLE_FLOW_COOKIE];
    // Another browser (or none) brings this state back: a forged return is never used.
    if (!binding || !same(sha256(binding), flow.binding)) {
      return this.outcome(flow.locale, flow.intent, 'failed');
    }
    if (query.error === 'access_denied') return this.outcome(flow.locale, flow.intent, 'cancelled');

    let claims: oidc.IDToken;
    try {
      const current = new URL(this.redirectUri);
      for (const [key, value] of Object.entries(query)) {
        if (typeof value === 'string') current.searchParams.set(key, value);
      }
      const tokens = await oidc.authorizationCodeGrant(await this.client(), current, {
        pkceCodeVerifier: flow.verifier,
        expectedState: state,
        expectedNonce: flow.nonce,
        idTokenExpected: true,
      });
      claims = tokens.claims()!;
    } catch (error) {
      this.logger.warn(`google answer refused: ${(error as Error).message}`);
      return this.outcome(flow.locale, flow.intent, 'failed');
    }
    const identity: Pending = {
      sub: claims.sub,
      // An address Google has not verified is never shown as the user's.
      email:
        claims.email_verified === true && typeof claims.email === 'string' ? claims.email : null,
      firstName: typeof claims.given_name === 'string' ? claims.given_name.slice(0, 60) : '',
      lastName: typeof claims.family_name === 'string' ? claims.family_name.slice(0, 60) : '',
    };

    if (flow.intent === 'link') return this.link(flow, identity, cookies, ip);
    const linked = await this.prisma.client.user.findUnique({ where: { googleSub: identity.sub } });
    if (linked) return this.signIn(linked, flow.locale, res, cookies, ip);
    if (flow.intent === 'login') {
      // Closed beta, or an address Google has not verified: the message and the two ways.
      if (this.beta.closed || !identity.email) {
        return this.outcome(flow.locale, 'login', 'no_account');
      }
      // An account already uses this address without Google: never linked on the way, its owner
      // signs in another way and links Google from "Mon compte".
      const holder = await this.prisma.client.user.findUnique({
        where: { email: identity.email.toLowerCase() },
        select: { id: true },
      });
      if (holder) return this.outcome(flow.locale, 'login', 'email_exists');
    }
    // A sign-up, asked or met at sign-in: the number, its SMS code and, in closed beta, the
    // invitation code are still asked for.
    const token = random();
    await this.redis.client.set(pendingKey(token), JSON.stringify(identity), 'EX', SIGNUP_SECONDS);
    this.cookie(res, GOOGLE_SIGNUP_COOKIE, token, SIGNUP_SECONDS);
    return this.outcome(flow.locale, 'signup', 'signup');
  }

  private outcome(locale: Locale, intent: Flow['intent'], outcome: GoogleOutcome): string {
    const page = intent === 'link' ? 'account' : intent;
    return `/${locale}/${page}#google=${outcome}`;
  }

  private async signIn(
    user: Parameters<AuthService['openSession']>[0],
    locale: Locale,
    res: Response,
    cookies: Record<string, string> | undefined,
    ip: string,
  ): Promise<string> {
    try {
      const me = await this.auth.openSession(user, res, cookies?.[SESSION_COOKIE]);
      await this.clearPending(cookies?.[GOOGLE_SIGNUP_COOKIE], res);
      await googleAudit(this.prisma.client, 'GOOGLE_SIGNED_IN', user.id, ip, {});
      return `/${locale}/${me.currentSpaceId ? 'app' : 'spaces'}`;
    } catch (error) {
      if (error instanceof ApiError) return this.outcome(locale, 'login', 'failed');
      throw error;
    }
  }

  /** Links the Google account to the account that asked, if its session is still the one. */
  private async link(
    flow: Flow,
    identity: GoogleIdentity,
    cookies: Record<string, string> | undefined,
    ip: string,
  ): Promise<string> {
    const session = await this.sessions.read(cookies?.[SESSION_COOKIE]);
    const user =
      session && session.key === flow.sessionKey && session.userId === flow.userId
        ? await this.prisma.client.user.findUnique({ where: { id: session.userId } })
        : null;
    if (!session || !user || user.disabledAt) return this.outcome(flow.locale, 'link', 'failed');
    try {
      const result = await this.auth.setGoogle({ user, session }, identity, ip);
      return this.outcome(flow.locale, 'link', result === 'linked' ? 'linked' : 'already_linked');
    } catch (error) {
      // The SMS code confirmed before leaving for Google has expired meanwhile.
      if (error instanceof ApiError) return this.outcome(flow.locale, 'link', 'failed');
      throw error;
    }
  }

  /** Starts linking the Google account of a signed-in user (recent SMS code required). */
  async startLink(auth: AuthContext, locale: Locale, res: Response, ip: string): Promise<string> {
    this.requireEnabled();
    this.auth.assertReauth(auth.session);
    return this.start('link', locale, res, ip, {
      userId: auth.user.id,
      sessionKey: auth.session.key,
    });
  }

  /** The identity of the Google sign-up of this browser, to prefill the form. */
  async pending(token: string | undefined): Promise<GooglePending> {
    const identity = await this.readPending(token);
    if (!identity) throw new ApiError(HttpStatus.GONE, 'google_expired');
    return { email: identity.email, firstName: identity.firstName, lastName: identity.lastName };
  }

  async readPending(token: string | undefined): Promise<Pending | null> {
    if (!token) return null;
    const raw = await this.redis.client.get(pendingKey(token));
    return raw ? (JSON.parse(raw) as Pending) : null;
  }

  /** Forgets the Google sign-up of this browser (account created, or signed in to another). */
  async clearPending(token: string | undefined, res: Response): Promise<void> {
    if (token) await this.redis.client.del(pendingKey(token));
    res.clearCookie(GOOGLE_SIGNUP_COOKIE, this.sessions.cookieOptions());
  }
}
