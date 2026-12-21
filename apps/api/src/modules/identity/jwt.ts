import { SignJWT, jwtVerify } from "jose";
import type { UserRole } from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";

export interface AccessTokenClaims {
  sub: string;
  role: UserRole;
  phoneVerified: boolean;
  emailVerified: boolean;
}

export class JwtService {
  private readonly secretKey: Uint8Array;
  private readonly ttlSeconds: number;

  constructor(env: AppEnv) {
    this.secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
    this.ttlSeconds = env.JWT_ACCESS_TTL_SECONDS;
  }

  async signAccessToken(claims: AccessTokenClaims): Promise<string> {
    return new SignJWT({
      role: claims.role,
      phoneVerified: claims.phoneVerified,
      emailVerified: claims.emailVerified
    })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(claims.sub)
      .setIssuedAt()
      .setIssuer("ryvv-api")
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.secretKey);
  }

  async verifyAccessToken(token: string): Promise<AccessTokenClaims> {
    const { payload } = await jwtVerify(token, this.secretKey, {
      issuer: "ryvv-api"
    });

    if (!payload.sub || typeof payload.role !== "string") {
      throw new Error("Malformed access token claims");
    }

    return {
      sub: payload.sub,
      role: payload.role as UserRole,
      phoneVerified: Boolean(payload.phoneVerified),
      emailVerified: Boolean(payload.emailVerified)
    };
  }
}
