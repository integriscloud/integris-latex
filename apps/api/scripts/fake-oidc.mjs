// A fake OpenID provider standing for Google in the tests (never in production: env.ts refuses
// another GOOGLE_ISSUER there). It implements what the sign-in with Google uses: discovery, the
// authorization page (a form to choose the identity, or to refuse), the code exchanged for an ID
// token signed RS256 with its published key (PKCE S256 checked, client authenticated by its
// secret), the keys. A field of the form spoils the token on purpose (`tamper`), to test that the
// API refuses it.
//   node apps/api/scripts/fake-oidc.mjs [port] [client id] [client secret]
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const html = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const body = (request) =>
  new Promise((resolve) => {
    let data = '';
    request.on('data', (chunk) => (data += chunk));
    request.on('end', () => resolve(new URLSearchParams(data)));
  });

/**
 * Starts the provider on 127.0.0.1:`port` (0: any free port). Resolves with its issuer and
 * `close()`. `identity` (optional) answers every authorization at once, without the form.
 */
export async function startFakeOidc({ port = 0, clientId, clientSecret, identity } = {}) {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const other = await generateKeyPair('RS256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'fake-1', alg: 'RS256', use: 'sig' };
  const codes = new Map();
  let issuer = '';

  const sign = async (claims, tamper) => {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      ...claims,
      iss: tamper === 'iss' ? 'https://evil.example' : issuer,
      aud: tamper === 'aud' ? 'another-client' : clientId,
      azp: clientId,
      iat: now - (tamper === 'exp' ? 7200 : 0),
      exp: tamper === 'exp' ? now - 3600 : now + 600,
      nonce: tamper === 'nonce' ? 'another-nonce' : claims.nonce,
    };
    const key = tamper === 'signature' ? other.privateKey : privateKey;
    return new SignJWT(payload).setProtectedHeader({ alg: 'RS256', kid: 'fake-1' }).sign(key);
  };

  const decide = (params, chosen) => {
    const redirect = new URL(params.redirect_uri);
    if (chosen.refuse) {
      redirect.searchParams.set('error', 'access_denied');
    } else {
      const code = randomBytes(24).toString('base64url');
      codes.set(code, { ...params, identity: chosen });
      redirect.searchParams.set('code', code);
    }
    redirect.searchParams.set('state', params.state);
    return redirect.href;
  };

  const server = createServer(async (request, response) => {
    const url = new URL(request.url, issuer);
    const send = (status, type, text, headers = {}) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers });
      response.end(text);
    };
    const json = (status, value) => send(status, 'application/json', JSON.stringify(value));

    if (url.pathname === '/.well-known/openid-configuration') {
      return json(200, {
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        response_types_supported: ['code'],
        subject_types_supported: ['public'],
        id_token_signing_alg_values_supported: ['RS256'],
        scopes_supported: ['openid', 'email', 'profile'],
        token_endpoint_auth_methods_supported: ['client_secret_post'],
        code_challenge_methods_supported: ['S256'],
      });
    }
    if (url.pathname === '/jwks') return json(200, { keys: [jwk] });

    if (url.pathname === '/authorize' && request.method === 'GET') {
      const params = Object.fromEntries(url.searchParams);
      const scopes = (params.scope ?? '').split(' ');
      const problems = [
        params.client_id !== clientId && 'client_id',
        params.response_type !== 'code' && 'response_type',
        !scopes.includes('openid') && 'scope',
        scopes.some((scope) => !['openid', 'email', 'profile'].includes(scope)) && 'scope',
        params.code_challenge_method !== 'S256' && 'code_challenge_method',
        !params.code_challenge && 'code_challenge',
        !params.state && 'state',
        !params.nonce && 'nonce',
        !params.redirect_uri && 'redirect_uri',
      ].filter(Boolean);
      if (problems.length)
        return send(400, 'text/plain', `invalid request: ${problems.join(', ')}`);
      if (identity) return send(302, 'text/plain', '', { location: decide(params, identity) });
      const hidden = Object.entries(params)
        .map(([key, value]) => `<input type="hidden" name="${html(key)}" value="${html(value)}">`)
        .join('');
      return send(
        200,
        'text/html; charset=utf-8',
        `<!doctype html><title>Fake Google</title><h1>Fake Google</h1>
<form method="post" action="/authorize">${hidden}
<label>sub <input name="sub" value="fake-sub-1"></label>
<label>email <input name="email" value="alex.demo@example.com"></label>
<label>email_verified <input name="email_verified" value="true"></label>
<label>given_name <input name="given_name" value="Alex"></label>
<label>family_name <input name="family_name" value="Démo"></label>
<label>tamper <select name="tamper"><option value="">none</option><option>aud</option><option>iss</option><option>exp</option><option>nonce</option><option>signature</option></select></label>
<button name="decision" value="allow">Allow</button>
<button name="decision" value="refuse">Refuse</button>
</form>`,
      );
    }
    if (url.pathname === '/authorize' && request.method === 'POST') {
      const form = Object.fromEntries(await body(request));
      const chosen = {
        refuse: form.decision === 'refuse',
        sub: form.sub,
        email: form.email,
        email_verified: form.email_verified === 'true',
        given_name: form.given_name,
        family_name: form.family_name,
        tamper: form.tamper || '',
      };
      return send(302, 'text/plain', '', { location: decide(form, chosen) });
    }

    if (url.pathname === '/token' && request.method === 'POST') {
      const form = await body(request);
      const grant = codes.get(form.get('code') ?? '');
      codes.delete(form.get('code') ?? '');
      const challenge = createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url');
      if (
        !grant ||
        form.get('grant_type') !== 'authorization_code' ||
        form.get('client_id') !== clientId ||
        form.get('client_secret') !== clientSecret ||
        form.get('redirect_uri') !== grant.redirect_uri ||
        challenge !== grant.code_challenge
      ) {
        return json(400, { error: 'invalid_grant' });
      }
      const { identity: who } = grant;
      return json(200, {
        access_token: randomBytes(24).toString('base64url'),
        token_type: 'Bearer',
        expires_in: 3600,
        scope: grant.scope,
        id_token: await sign(
          {
            sub: who.sub,
            email: who.email,
            email_verified: who.email_verified,
            given_name: who.given_name,
            family_name: who.family_name,
            nonce: grant.nonce,
          },
          who.tamper,
        ),
      });
    }
    return send(404, 'text/plain', 'not found');
  });

  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  issuer = `http://127.0.0.1:${server.address().port}`;
  return { issuer, close: () => new Promise((resolve) => server.close(resolve)) };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [port = '4600', clientId = 'fake-google-client', clientSecret = 'fake-google-secret'] =
    process.argv.slice(2);
  const { issuer } = await startFakeOidc({ port: Number(port), clientId, clientSecret });
  console.log(`fake OpenID provider on ${issuer}`);
}
