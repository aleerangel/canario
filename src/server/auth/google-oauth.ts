import { Google, decodeIdToken, generateCodeVerifier, generateState } from 'arctic';
import { AppError } from '../../domain/errors';

export interface GoogleUserProfile {
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface GoogleOAuthProvider {
  createAuthorizationURL(state: string, codeVerifier: string): URL;
  exchangeCodeForProfile(code: string, codeVerifier: string): Promise<GoogleUserProfile>;
}

interface GoogleIdTokenClaims {
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

export function generateOAuthStateAndVerifier(): { state: string; codeVerifier: string } {
  return {
    state: generateState(),
    codeVerifier: generateCodeVerifier(),
  };
}

export function createArcticGoogleOAuthProvider(config: {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): GoogleOAuthProvider {
  const google = new Google(config.clientId, config.clientSecret, config.redirectUri);

  return {
    createAuthorizationURL(state: string, codeVerifier: string): URL {
      return google.createAuthorizationURL(state, codeVerifier, ['openid', 'profile', 'email']);
    },

    async exchangeCodeForProfile(code: string, codeVerifier: string): Promise<GoogleUserProfile> {
      try {
        const tokens = await google.validateAuthorizationCode(code, codeVerifier);
        const claims = decodeIdToken(tokens.idToken()) as GoogleIdTokenClaims;

        const email = typeof claims.email === 'string' ? claims.email : '';
        const emailVerified = claims.email_verified === true;
        const name =
          typeof claims.name === 'string' && claims.name.trim().length > 0
            ? claims.name.trim()
            : email.split('@')[0] || 'Titular';

        if (!email) {
          throw new AppError({
            code: 'UNAUTHORIZED',
            message: 'Nao foi possivel obter o e-mail da conta Google.',
            stateMutated: false,
          });
        }

        return { email, emailVerified, name };
      } catch (error) {
        if (error instanceof AppError) {
          throw error;
        }
        throw new AppError({
          code: 'UNAUTHORIZED',
          message: 'Falha ao validar autenticacao com o Google OAuth.',
          stateMutated: false,
        });
      }
    },
  };
}
