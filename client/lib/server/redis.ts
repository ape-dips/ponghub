import "server-only";

import { Redis } from "@upstash/redis";
import { createClient } from "redis";
import { ServerError } from "@/lib/server/errors";

const REST_URL = (process.env.KV_REST_API_URL ?? "").trim();
const TOKEN = (process.env.KV_REST_API_TOKEN ?? "").trim();
const KV_DEBUG = (process.env.KV_DEBUG ?? "").trim();
const LOCAL_REDIS_URL = (process.env.REDIS_URL ?? "").trim();
const FORCE_LOCAL_REDIS = (process.env.KV_USE_LOCAL_REDIS ?? "").trim();

export function kvDebugEnabled(): boolean {
	return isTruthy(KV_DEBUG);
}

export function kvDebug(level: "info" | "warn" | "error", message: string, ...args: unknown[]) {
	if (!kvDebugEnabled()) {
		return;
	}
	console[level](`[KV DEBUG] ${message}`, ...args);
}

function logDebug(message: string) {
	kvDebug("info", message);
}

function isTruthy(value: string): boolean {
	if (!value) {
		return false;
	}
	const normalized = value.trim().toLowerCase();
	return normalized !== "0" && normalized !== "false" && normalized !== "no" && normalized !== "off";
}

function requireEnvValue(name: string, value: string): string {
	if (!value) {
		throw new ServerError(`Missing ${name} environment variable`);
	}
	return value;
}

type RedisLike = {
	get: <T>(key: string) => Promise<T | null>;
	set: <T>(key: string, value: T) => Promise<unknown>;
	type: (key: string) => Promise<string>;
	json: {
		get: (key: string) => Promise<unknown>;
	};
	/** SET key token NX PX ttlMs. True when this caller now holds the lock. */
	acquireLock: (key: string, token: string, ttlMs: number) => Promise<boolean>;
	/** Deletes the lock only if `token` still holds it, so an expired holder can't free someone else's lock. */
	releaseLock: (key: string, token: string) => Promise<void>;
	/** INCR key; the first hit sets it to expire after ttlMs. Returns the new count. */
	countHit: (key: string, ttlMs: number) => Promise<number>;
	/** The count and the milliseconds until it expires (0 when there is none). */
	readCounter: (key: string) => Promise<{ count: number; msLeft: number }>;
	del: (key: string) => Promise<void>;
};

const counterFrom = (raw: unknown, pttl: number) => ({ count: Number(raw ?? 0) || 0, msLeft: Math.max(pttl, 0) });

// Compare-and-delete must be one atomic step, so it runs as a Lua script.
// Both node-redis (EVAL) and the Upstash REST API support it.
const RELEASE_LOCK_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) end return 0`;

// Upstash's client serializes non-string arguments as JSON but sends strings
// as-is, so the lock token stored by SET and compared in Lua is the same text.
function upstashRedis(redis: Redis): RedisLike {
	return {
		get: <T>(key: string) => redis.get<T>(key),
		set: <T>(key: string, value: T) => redis.set(key, value),
		type: (key: string) => redis.type(key),
		json: { get: (key: string) => redis.json.get(key) },
		acquireLock: async (key: string, token: string, ttlMs: number) =>
			(await redis.set(key, token, { nx: true, px: ttlMs })) === "OK",
		releaseLock: async (key: string, token: string) => {
			await redis.eval(RELEASE_LOCK_SCRIPT, [key], [token]);
		},
		countHit: async (key: string, ttlMs: number) => {
			const count = await redis.incr(key);
			if (count === 1) await redis.pexpire(key, ttlMs);
			return count;
		},
		readCounter: async (key: string) => {
			const [raw, pttl] = await Promise.all([redis.get<number>(key), redis.pttl(key)]);
			return counterFrom(raw, pttl);
		},
		del: async (key: string) => {
			await redis.del(key);
		},
	};
}

const useLocalRedis = Boolean(LOCAL_REDIS_URL) && (isTruthy(FORCE_LOCAL_REDIS) || !REST_URL);

let redisRead: RedisLike;
let redisWrite: RedisLike;

if (useLocalRedis) {
	const connectLocalClient = () => {
		const client = createClient({ url: LOCAL_REDIS_URL });
		client.on("error", (error) => {
			logDebug(`Local Redis error: ${error instanceof Error ? error.message : String(error)}`);
		});
		return client.connect().then(() => client);
	};
	// Inferred rather than spelled out: redis 6's client generics don't fit
	// a plain ReturnType<typeof createClient> annotation.
	let localClientPromise: ReturnType<typeof connectLocalClient> | null = null;

	const getLocalClient = () => (localClientPromise ??= connectLocalClient());

	const parseLocalValue = <T>(value: string | null): T | null => {
		if (value === null) {
			return null;
		}
		try {
			return JSON.parse(value) as T;
		} catch {
			return value as T;
		}
	};

	const localRedis: RedisLike = {
		get: async <T>(key: string) => {
			const client = await getLocalClient();
			const value = await client.get(key);
			return parseLocalValue<T>(value);
		},
		set: async <T>(key: string, value: T) => {
			const client = await getLocalClient();
			await client.set(key, JSON.stringify(value));
		},
		type: async (key: string) => {
			const client = await getLocalClient();
			return client.type(key);
		},
		json: {
			get: async () => {
				throw new Error("RedisJSON is not available in local Redis");
			},
		},
		acquireLock: async (key: string, token: string, ttlMs: number) => {
			const client = await getLocalClient();
			const reply = await client.set(key, token, {
				condition: "NX",
				expiration: { type: "PX", value: ttlMs },
			});
			return reply === "OK";
		},
		releaseLock: async (key: string, token: string) => {
			const client = await getLocalClient();
			await client.eval(RELEASE_LOCK_SCRIPT, { keys: [key], arguments: [token] });
		},
		countHit: async (key: string, ttlMs: number) => {
			const client = await getLocalClient();
			const count = await client.incr(key);
			if (count === 1) await client.pExpire(key, ttlMs);
			return count;
		},
		readCounter: async (key: string) => {
			const client = await getLocalClient();
			const [raw, pttl] = await Promise.all([client.get(key), client.pTTL(key)]);
			return counterFrom(raw, pttl);
		},
		del: async (key: string) => {
			const client = await getLocalClient();
			await client.del(key);
		},
	};

	logDebug("Using local Redis connection");
	redisRead = localRedis;
	redisWrite = localRedis;
} else {
	const url = requireEnvValue("KV_REST_API_URL", REST_URL);

	try {
		const host = new URL(url).host;
		logDebug(`Using KV REST host: ${host}`);
	} catch {
		logDebug("KV_REST_API_URL is not a valid URL");
	}

	logDebug(`KV token present: ${Boolean(TOKEN)}`);

	const kvToken = requireEnvValue("KV_REST_API_TOKEN", TOKEN);
	redisRead = upstashRedis(new Redis({ url, token: kvToken }));
	redisWrite = upstashRedis(new Redis({ url, token: kvToken }));
}

export { redisRead, redisWrite };
