import crypto from "node:crypto";
import zlib from "node:zlib";
import type { AppEnv } from "../../config/env.js";

export interface VoiceCallTokenPayload {
  provider: "agora" | "webrtc";
  channelName: string;
  expiresInSeconds: number;
  agora?: {
    appId: string;
    token: string;
    uid: number;
  };
  webrtc?: {
    iceServers: Array<{ urls: string[] }>;
  };
}

function packUint16LE(v: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(v & 0xffff, 0);
  return b;
}

function packUint32LE(v: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(v >>> 0, 0);
  return b;
}

function packString(s: string): Buffer {
  const bytes = Buffer.from(s, "utf8");
  return Buffer.concat([packUint16LE(bytes.length), bytes]);
}

/**
 * Pure Node.js Agora AccessToken2 (007) RTC token generator (zero external dependencies).
 * Produces valid publisher voice tokens for Agora's 10,000 free monthly voice minutes tier.
 */
function buildAgoraRtcToken007(params: {
  appId: string;
  appCertificate: string;
  channelName: string;
  uid: number;
  ttlSeconds: number;
}): string {
  const { appId, appCertificate, channelName, uid, ttlSeconds } = params;
  const issueTs = Math.floor(Date.now() / 1000);
  const salt = crypto.randomInt(1, 0x7fffffff);
  const expire = ttlSeconds;
  const uidStr = uid === 0 ? "" : String(uid);

  // Service RTC (type = 1) with JoinChannel (1) + PublishAudioStream (2) privileges
  const privExpire = issueTs + ttlSeconds;
  const privileges = Buffer.concat([
    packUint16LE(2), // 2 privilege entries
    packUint16LE(1),
    packUint32LE(privExpire),
    packUint16LE(2),
    packUint32LE(privExpire)
  ]);

  const servicePayload = Buffer.concat([
    packUint16LE(1), // kServiceTypeRtc = 1
    privileges,
    packString(channelName),
    packString(uidStr)
  ]);

  const signingBuf = Buffer.concat([
    packString(appId),
    packUint32LE(issueTs),
    packUint32LE(expire),
    packUint32LE(salt),
    packUint16LE(1), // 1 service
    servicePayload
  ]);

  const signingKey1 = crypto
    .createHmac("sha256", packUint32LE(issueTs))
    .update(appCertificate)
    .digest();
  const signingKey2 = crypto
    .createHmac("sha256", packUint32LE(salt))
    .update(signingKey1)
    .digest();
  const signature = crypto.createHmac("sha256", signingKey2).update(signingBuf).digest();

  const content = Buffer.concat([packUint16LE(signature.length), signature, signingBuf]);
  const compressed = zlib.deflateSync(content);
  return `007${compressed.toString("base64")}`;
}

/**
 * Generates trip-scoped private VoIP call credentials:
 * - If AGORA_APP_ID + AGORA_APP_CERTIFICATE are set -> issues Agora RTC 007 voice token (10k free min/mo).
 * - Otherwise -> returns public STUN ICE config for direct WebRTC peer-to-peer audio over Socket.IO signaling.
 */
export function issueTripVoiceCallToken(params: {
  env: AppEnv;
  tripId: string;
  userId: string;
  ttlSeconds?: number;
}): VoiceCallTokenPayload {
  const ttlSeconds = params.ttlSeconds ?? 900;
  const channelName = `ryvv_trip_${params.tripId.replace(/-/g, "").slice(0, 24)}`;

  if (params.env.AGORA_APP_ID && params.env.AGORA_APP_CERTIFICATE) {
    // Stable numeric UID derived from userId UUID
    const hash = crypto.createHash("sha256").update(params.userId).digest();
    const uid = (hash.readUInt32BE(0) % 2_000_000_000) + 1;
    const token = buildAgoraRtcToken007({
      appId: params.env.AGORA_APP_ID,
      appCertificate: params.env.AGORA_APP_CERTIFICATE,
      channelName,
      uid,
      ttlSeconds
    });

    return {
      provider: "agora",
      channelName,
      expiresInSeconds: ttlSeconds,
      agora: {
        appId: params.env.AGORA_APP_ID,
        token,
        uid
      }
    };
  }

  return {
    provider: "webrtc",
    channelName,
    expiresInSeconds: ttlSeconds,
    webrtc: {
      iceServers: [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
      ]
    }
  };
}
