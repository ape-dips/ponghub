import "server-only";

import { Redis } from "@upstash/redis";
import { createClient } from "redis";
import { ServerError } from "@/lib/server/errors";

const REST_URL = (process.env.KV_REST_API_URL ?? "").trim();
const READ_TOKEN = (process.env.KV_REST_API_READ_ONLY_TOKEN ?? "").trim();
const WRITE_TOKEN = (process.env.KV_REST_API_TOKEN ?? "").trim();
const KV_DEBUG = (process.env.KV_DEBUG ?? "").trim();
const LOCAL_REDIS_URL = (process.env.REDIS_URL ?? "").trim();
const FORCE_LOCAL_REDIS = (process.env.KV_USE_LOCAL_REDIS ?? "").trim();

function logDebug(message: string) {
	if (!KV_DEBUG || KV_DEBUG === "0" || KV_DEBUG.toLowerCase() === "false") {
		return;
	}
	console.info(`[KV DEBUG] ${message}`);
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
};

const useLocalRedis = Boolean(LOCAL_REDIS_URL) && (isTruthy(FORCE_LOCAL_REDIS) || !REST_URL);

let redisRead: RedisLike;
let redisWrite: RedisLike;

if (useLocalRedis) {
	type LocalClient = ReturnType<typeof createClient>;
	let localClientPromise: Promise<LocalClient> | null = null;

	const getLocalClient = async (): Promise<LocalClient> => {
		if (!localClientPromise) {
			const client = createClient({ url: LOCAL_REDIS_URL });
			client.on("error", (error) => {
				logDebug(`Local Redis error: ${error instanceof Error ? error.message : String(error)}`);
			});
			localClientPromise = client.connect().then(() => client);
		}
		return localClientPromise;
	};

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

	logDebug(`Read token present: ${Boolean(READ_TOKEN)}`);
	logDebug(`Write token present: ${Boolean(WRITE_TOKEN)}`);

	redisRead = new Redis({
		url,
		token: requireEnvValue("KV_REST_API_READ_ONLY_TOKEN", READ_TOKEN),
	});

	redisWrite = new Redis({
		url,
		token: requireEnvValue("KV_REST_API_TOKEN", WRITE_TOKEN),
	});
}

export { redisRead, redisWrite };
