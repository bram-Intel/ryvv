import crypto from "node:crypto";

export function generateSixDigitOtp(): string {
  return String(crypto.randomInt(100_000, 1_000_000));
}

export function generateSalt(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function hashOtpCode(code: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${code}`).digest("hex");
}

/** Constant-time verification to prevent timing side-channels. */
export function verifyOtpHash(code: string, salt: string, expectedHash: string): boolean {
  const candidate = Buffer.from(hashOtpCode(code, salt), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}
