import crypto from "node:crypto";
import type { AppEnv } from "../../config/env.js";

export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
  expiresInSeconds: number;
  method: "PUT";
  requiredHeaders: Record<string, string>;
  provider: "cloudflare-r2" | "local-dev-mock";
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Zero-bloat AWS SigV4 Presigned PUT URL generator for Cloudflare R2 ($0 egress).
 * Falls back cleanly to a local dev mock URL when R2 credentials are unset in dev/test.
 */
export class R2StorageService {
  constructor(private readonly env: AppEnv) {}

  createKycPresignedUpload(params: {
    driverId: string;
    docType: string;
    contentType: string;
    expiresInSeconds?: number;
  }): PresignedUploadResult {
    const expiresInSeconds = params.expiresInSeconds ?? 600;
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "application/pdf": "pdf"
    };
    const ext = extMap[params.contentType] ?? "bin";
    const safeDoc = params.docType.toLowerCase().replace(/[^a-z0-9_-]/g, "");
    const objectId = crypto.randomUUID();
    const storageKey = `kyc/${params.driverId}/${safeDoc}/${objectId}.${ext}`;

    const hasR2 =
      Boolean(this.env.R2_ACCOUNT_ID) &&
      Boolean(this.env.R2_ACCESS_KEY_ID) &&
      Boolean(this.env.R2_SECRET_ACCESS_KEY);

    if (!hasR2) {
      return {
        uploadUrl: `https://r2-dev.ryvv.local/${this.env.R2_BUCKET_NAME}/${storageKey}?mock=1`,
        storageKey,
        expiresInSeconds,
        method: "PUT",
        requiredHeaders: { "Content-Type": params.contentType },
        provider: "local-dev-mock"
      };
    }

    const host = `${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const canonicalUri = `/${this.env.R2_BUCKET_NAME}/${storageKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const queryParams: [string, string][] = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${this.env.R2_ACCESS_KEY_ID}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expiresInSeconds)],
      ["X-Amz-SignedHeaders", "content-type;host"]
    ];
    queryParams.sort(([a], [b]) => a.localeCompare(b));

    const canonicalQuery = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join("&");

    const canonicalHeaders = `content-type:${params.contentType}\nhost:${host}\n`;
    const canonicalRequest = [
      "PUT",
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      "content-type;host",
      "UNSIGNED-PAYLOAD"
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest)
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.env.R2_SECRET_ACCESS_KEY}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = hmacSha256(kSigning, stringToSign).toString("hex");

    const uploadUrl = `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;

    return {
      uploadUrl,
      storageKey,
      expiresInSeconds,
      method: "PUT",
      requiredHeaders: { "Content-Type": params.contentType },
      provider: "cloudflare-r2"
    };
  }

  /**
   * Generates a short-lived AWS SigV4 Presigned GET URL for Admin KYC document inspection.
   * Keeps the R2 bucket 100% private while letting Ops inspect driver uploads securely.
   */
  createKycPresignedRead(
    storageKey: string,
    expiresInSeconds = 300,
    signedAtOverride?: Date
  ): { viewUrl: string; expiresInSeconds: number; provider: "cloudflare-r2" | "local-dev-mock" } {
    const hasR2 =
      Boolean(this.env.R2_ACCOUNT_ID) &&
      Boolean(this.env.R2_ACCESS_KEY_ID) &&
      Boolean(this.env.R2_SECRET_ACCESS_KEY);

    if (!hasR2) {
      return {
        viewUrl: `https://r2-dev.ryvv.local/${this.env.R2_BUCKET_NAME}/${storageKey}?mock-read=1`,
        expiresInSeconds,
        provider: "local-dev-mock"
      };
    }

    const host = `${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const canonicalUri = `/${this.env.R2_BUCKET_NAME}/${storageKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const now = signedAtOverride ?? new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const queryParams: [string, string][] = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${this.env.R2_ACCESS_KEY_ID}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expiresInSeconds)],
      ["X-Amz-SignedHeaders", "host"]
    ];
    queryParams.sort(([a], [b]) => a.localeCompare(b));

    const canonicalQuery = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join("&");

    const canonicalHeaders = `host:${host}\n`;
    const canonicalRequest = [
      "GET",
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      "host",
      "UNSIGNED-PAYLOAD"
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest)
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.env.R2_SECRET_ACCESS_KEY}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = hmacSha256(kSigning, stringToSign).toString("hex");

    const viewUrl = `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
    return { viewUrl, expiresInSeconds, provider: "cloudflare-r2" };
  }

  /**
   * Generates a short-lived AWS SigV4 Presigned PUT URL for a user/driver profile photo in R2.
   */
  createAvatarPresignedUpload(params: {
    userId: string;
    contentType: string;
    expiresInSeconds?: number;
  }): PresignedUploadResult {
    const expiresInSeconds = params.expiresInSeconds ?? 600;
    const extMap: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp"
    };
    const ext = extMap[params.contentType] ?? "jpg";
    const objectId = crypto.randomUUID();
    const storageKey = `avatars/${params.userId}/${objectId}.${ext}`;

    const hasR2 =
      Boolean(this.env.R2_ACCOUNT_ID) &&
      Boolean(this.env.R2_ACCESS_KEY_ID) &&
      Boolean(this.env.R2_SECRET_ACCESS_KEY);

    if (!hasR2) {
      return {
        uploadUrl: `https://r2-dev.ryvv.local/${this.env.R2_BUCKET_NAME}/${storageKey}?mock=1`,
        storageKey,
        expiresInSeconds,
        method: "PUT",
        requiredHeaders: { "Content-Type": params.contentType },
        provider: "local-dev-mock"
      };
    }

    const host = `${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
    const canonicalUri = `/${this.env.R2_BUCKET_NAME}/${storageKey
      .split("/")
      .map(encodeRfc3986)
      .join("/")}`;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const region = "auto";
    const service = "s3";
    const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

    const queryParams: [string, string][] = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      ["X-Amz-Credential", `${this.env.R2_ACCESS_KEY_ID}/${credentialScope}`],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expiresInSeconds)],
      ["X-Amz-SignedHeaders", "content-type;host"]
    ];
    queryParams.sort(([a], [b]) => a.localeCompare(b));

    const canonicalQuery = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join("&");

    const canonicalHeaders = `content-type:${params.contentType}\nhost:${host}\n`;
    const canonicalRequest = [
      "PUT",
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      "content-type;host",
      "UNSIGNED-PAYLOAD"
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      sha256Hex(canonicalRequest)
    ].join("\n");

    const kDate = hmacSha256(`AWS4${this.env.R2_SECRET_ACCESS_KEY}`, dateStamp);
    const kRegion = hmacSha256(kDate, region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, "aws4_request");
    const signature = hmacSha256(kSigning, stringToSign).toString("hex");

    const uploadUrl = `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;

    return {
      uploadUrl,
      storageKey,
      expiresInSeconds,
      method: "PUT",
      requiredHeaders: { "Content-Type": params.contentType },
      provider: "cloudflare-r2"
    };
  }

  /**
   * Resolves a stored avatar value (either an external https:// URL or an internal r2:<key>)
   * into a deterministic 6-hour bucketed SigV4 HTTPS URL (12h expiry).
   * Returning the exact same URL byte-for-byte within each 6h window ensures 100% disk/memory
   * image cache hits on Android, iOS, and Web — zero avatar flicker or re-downloading!
   */
  resolveAvatarUrl(rawAvatar: string | null | undefined, _expiresInSeconds = 3600): string | null {
    if (!rawAvatar) return null;
    if (rawAvatar.startsWith("http://") || rawAvatar.startsWith("https://")) {
      return rawAvatar;
    }
    const key = rawAvatar.startsWith("r2:") ? rawAvatar.slice(3) : rawAvatar;
    if (!key) return null;
    const SIX_HOURS_MS = 6 * 3_600_000;
    const bucketStart = new Date(Math.floor(Date.now() / SIX_HOURS_MS) * SIX_HOURS_MS);
    return this.createKycPresignedRead(key, 43_200, bucketStart).viewUrl;
  }
}
