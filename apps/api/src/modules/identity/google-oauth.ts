import { createRemoteJWKSet, jwtVerify } from "jose";
import type { AppEnv } from "../../config/env.js";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"];

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  fullName: string | null;
  avatarUrl: string | null;
}

export class GoogleOAuthError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "GoogleOAuthError";
  }
}

export interface GoogleOAuthVerifier {
  verifyIdToken: (idToken: string) => Promise<VerifiedGoogleIdentity>;
}

export function parseGoogleClientIds(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
}

/**
 * Cryptographically verifies Google OAuth ID tokens against Google's rotating public JWKS.
 * Rejects tokens when GOOGLE_OAUTH_CLIENT_IDS is unset, audience mismatches, or email is unverified.
 */
export function createGoogleOAuthVerifier(env: AppEnv): GoogleOAuthVerifier {
  const allowedAudiences = parseGoogleClientIds(env.GOOGLE_OAUTH_CLIENT_IDS);

  return {
    async verifyIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
      if (allowedAudiences.length === 0) {
        throw new GoogleOAuthError(
          503,
          "OAUTH_NOT_CONFIGURED",
          "Google Sign-In is not configured yet on this server."
        );
      }

      let payload: Record<string, unknown>;
      try {
        const verified = await jwtVerify(idToken, GOOGLE_JWKS, {
          issuer: GOOGLE_ISSUERS,
          audience: allowedAudiences
        });
        payload = verified.payload;
      } catch {
        throw new GoogleOAuthError(
          401,
          "INVALID_GOOGLE_TOKEN",
          "Google sign-in token could not be verified or has expired."
        );
      }

      const sub = typeof payload.sub === "string" ? payload.sub : null;
      const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : null;
      const emailVerified = payload.email_verified === true;
      const fullName =
        typeof payload.name === "string" && payload.name.trim().length >= 2
          ? payload.name.trim().slice(0, 120)
          : null;
      const avatarUrl =
        typeof payload.picture === "string" && payload.picture.startsWith("https://")
          ? payload.picture
          : null;

      if (!sub || !email) {
        throw new GoogleOAuthError(
          401,
          "INVALID_GOOGLE_TOKEN",
          "Google account token is missing required email identity claims."
        );
      }

      if (!emailVerified) {
        throw new GoogleOAuthError(
          401,
          "GOOGLE_EMAIL_UNVERIFIED",
          "Your Google email address must be verified before signing in to RYVV."
        );
      }

      return { sub, email, emailVerified, fullName, avatarUrl };
    }
  };
}
