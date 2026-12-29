import crypto from "node:crypto";
import { devicePushTokens, eq, inArray, type RyvvDatabase } from "@ryvv/db";
import type { UserRole } from "@ryvv/shared";
import type { AppEnv } from "../../config/env.js";

export interface PushMessageInput {
  title: string;
  body: string;
  data?: Record<string, string>;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Zero-bloat Push Notification Engine supporting:
 * 1. Native Firebase Cloud Messaging (FCM HTTP v1) via RSA-SHA256 service account OAuth2
 * 2. Expo Push API (`ExponentPushToken[...]`) for Expo Go testing
 * Automatically prunes invalid/unregistered tokens and safely no-ops in test mode.
 */
export class PushNotificationService {
  private cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

  constructor(
    private readonly db: RyvvDatabase,
    private readonly env: AppEnv
  ) {}

  async registerToken(params: {
    userId: string;
    token: string;
    platform: "android" | "ios" | "web";
    appRole: UserRole;
  }): Promise<{ registered: boolean; provider: "fcm" | "expo" }> {
    const cleanToken = params.token.trim();
    const provider = cleanToken.startsWith("ExponentPushToken[") ? "expo" : "fcm";
    const now = new Date();

    await this.db
      .insert(devicePushTokens)
      .values({
        userId: params.userId,
        token: cleanToken,
        platform: params.platform,
        appRole: params.appRole,
        provider,
        updatedAt: now
      })
      .onConflictDoUpdate({
        target: devicePushTokens.token,
        set: {
          userId: params.userId,
          platform: params.platform,
          appRole: params.appRole,
          provider,
          updatedAt: now
        }
      });

    return { registered: true, provider };
  }

  isFcmConfigured(): boolean {
    return Boolean(
      this.env.FIREBASE_PROJECT_ID &&
        this.env.FIREBASE_CLIENT_EMAIL &&
        this.env.FIREBASE_PRIVATE_KEY
    );
  }

  async sendToUsers(
    userIds: string[],
    msg: PushMessageInput
  ): Promise<{ sent: number; failed: number }> {
    if (this.env.NODE_ENV === "test" || userIds.length === 0) {
      return { sent: 0, failed: 0 };
    }

    const tokens = await this.db
      .select()
      .from(devicePushTokens)
      .where(inArray(devicePushTokens.userId, userIds));

    if (tokens.length === 0) {
      return { sent: 0, failed: 0 };
    }

    let sent = 0;
    let failed = 0;

    const expoTokens = tokens.filter((t) => t.provider === "expo");
    const fcmTokens = tokens.filter((t) => t.provider === "fcm");

    if (expoTokens.length > 0) {
      try {
        const res = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(
            expoTokens.map((t) => ({
              to: t.token,
              sound: "default",
              title: msg.title,
              body: msg.body,
              data: msg.data ?? {}
            }))
          )
        });
        if (res.ok) sent += expoTokens.length;
        else failed += expoTokens.length;
      } catch {
        failed += expoTokens.length;
      }
    }

    if (fcmTokens.length > 0 && this.isFcmConfigured()) {
      const accessToken = await this.getFcmAccessToken().catch(() => null);
      if (!accessToken) {
        failed += fcmTokens.length;
      } else {
        const endpoint = `https://fcm.googleapis.com/v1/projects/${this.env.FIREBASE_PROJECT_ID}/messages:send`;
        for (const row of fcmTokens) {
          const res = await fetch(endpoint, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              message: {
                token: row.token,
                notification: { title: msg.title, body: msg.body },
                data: msg.data ?? {},
                android: { priority: "HIGH" }
              }
            })
          }).catch(() => null);

          if (res?.ok) {
            sent++;
          } else {
            failed++;
            if (res && (res.status === 404 || res.status === 410)) {
              await this.unregisterToken(row.token).catch(() => undefined);
            }
          }
        }
      }
    } else if (fcmTokens.length > 0) {
      failed += fcmTokens.length;
    }

    return { sent, failed };
  }

  async unregisterToken(token: string): Promise<void> {
    await this.db.delete(devicePushTokens).where(eq(devicePushTokens.token, token.trim()));
  }

  private async getFcmAccessToken(): Promise<string | null> {
    const projectId = this.env.FIREBASE_PROJECT_ID;
    const clientEmail = this.env.FIREBASE_CLIENT_EMAIL;
    const rawKey = this.env.FIREBASE_PRIVATE_KEY;
    if (!projectId || !clientEmail || !rawKey) return null;

    if (this.cachedAccessToken && this.cachedAccessToken.expiresAtMs > Date.now() + 60_000) {
      return this.cachedAccessToken.token;
    }

    const privateKey = rawKey.replace(/\\n/g, "\n");
    const iat = Math.floor(Date.now() / 1_000);
    const exp = iat + 3_500;
    const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64Url(
      JSON.stringify({
        iss: clientEmail,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat,
        exp
      })
    );
    const unsigned = `${header}.${claims}`;
    const signature = base64Url(
      crypto.sign("RSA-SHA256", Buffer.from(unsigned), privateKey)
    );
    const assertion = `${unsigned}.${signature}`;

    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${encodeURIComponent(assertion)}`
    });
    if (!res.ok) return null;

    const json = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!json.access_token) return null;

    this.cachedAccessToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + (json.expires_in ?? 3_500) * 1_000
    };
    return json.access_token;
  }

  async sendToUser(userId: string, msg: PushMessageInput): Promise<void> {
    if (this.env.NODE_ENV === "test") return;

    const tokens = await this.db
      .select()
      .from(devicePushTokens)
      .where(eq(devicePushTokens.userId, userId));

    if (tokens.length === 0) return;

    const expoTokens = tokens.filter((t) => t.provider === "expo");
    const fcmTokens = tokens.filter((t) => t.provider === "fcm");

    // 1. Expo Push API (great for Expo Go testing)
    if (expoTokens.length > 0) {
      await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(
          expoTokens.map((t) => ({
            to: t.token,
            sound: "default",
            title: msg.title,
            body: msg.body,
            data: msg.data ?? {}
          }))
        )
      }).catch(() => undefined);
    }

    // 2. Native Firebase FCM HTTP v1 API (production Android + iOS builds)
    if (fcmTokens.length > 0 && this.env.FIREBASE_PROJECT_ID) {
      const accessToken = await this.getFcmAccessToken().catch(() => null);
      if (!accessToken) return;

      const endpoint = `https://fcm.googleapis.com/v1/projects/${this.env.FIREBASE_PROJECT_ID}/messages:send`;
      for (const row of fcmTokens) {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            message: {
              token: row.token,
              notification: { title: msg.title, body: msg.body },
              data: msg.data ?? {},
              android: { priority: "HIGH" }
            }
          })
        }).catch(() => null);

        if (res && (res.status === 404 || res.status === 410)) {
          await this.unregisterToken(row.token).catch(() => undefined);
        }
      }
    }
  }
}
