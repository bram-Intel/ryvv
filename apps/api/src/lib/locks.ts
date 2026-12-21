import crypto from "node:crypto";
import type { Redis } from "ioredis";

/**
 * Safe Lua compare-and-delete unlock so a slow holder can NEVER delete another holder's lock.
 */
const RELEASE_LOCK_LUA = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
else
  return 0
end
`;

export class LockAcquisitionError extends Error {
  public readonly code = "LOCK_BUSY";
  constructor(resourceKey: string) {
    super(`Could not acquire distributed lock for ${resourceKey}`);
    this.name = "LockAcquisitionError";
  }
}

/**
 * O(1) Redis Distributed Mutex (SET NX PX + token-checked Lua unlock).
 * Paired with Postgres optimistic locking (`WHERE version = $v`) for mathematically atomic ride acceptance.
 */
export async function withDistributedLock<T>(
  redis: Redis,
  resourceKey: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<T> {
  const lockKey = `lock:${resourceKey}`;
  const token = crypto.randomUUID();

  const acquired = await redis.set(lockKey, token, "PX", ttlMs, "NX");
  if (acquired !== "OK") {
    throw new LockAcquisitionError(resourceKey);
  }

  try {
    return await fn();
  } finally {
    await redis.eval(RELEASE_LOCK_LUA, 1, lockKey, token).catch(() => {
      // Lock already expired naturally; safe to ignore
    });
  }
}
