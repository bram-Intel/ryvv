import { Redis } from "ioredis";

/**
 * Atomic O(1) Sliding-Window Counter Rate Limiter implemented as a Redis Lua script.
 * Returns [allowed (0|1), remaining, retryAfterSeconds].
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window_ms)
local count = redis.call('ZCARD', key)

if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = window_ms
  if oldest[2] then
    retry_ms = math.max(1000, (tonumber(oldest[2]) + window_ms) - now)
  end
  return {0, 0, math.ceil(retry_ms / 1000)}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms)
return {1, limit - count - 1, 0}
`;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface RedisService {
  client: Redis;
  checkRateLimit: (key: string, limit: number, windowSeconds: number) => Promise<RateLimitResult>;
  ping: () => Promise<boolean>;
  close: () => Promise<void>;
}

export function createRedisService(redisUrl: string): RedisService {
  const client = new Redis(redisUrl, {
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: false
  });

  return {
    client,
    async checkRateLimit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
      const now = Date.now();
      const windowMs = windowSeconds * 1_000;
      const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
      const res = (await client.eval(
        SLIDING_WINDOW_LUA,
        1,
        `rl:${key}`,
        String(now),
        String(windowMs),
        String(limit),
        member
      )) as [number, number, number];

      return {
        allowed: res[0] === 1,
        remaining: res[1],
        retryAfterSeconds: res[2]
      };
    },
    async ping(): Promise<boolean> {
      const pong = await client.ping();
      return pong === "PONG";
    },
    async close(): Promise<void> {
      await client.quit();
    }
  };
}
