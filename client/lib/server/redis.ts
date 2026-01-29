import "server-only";

import { Redis } from "@upstash/redis";
import { ServerError } from "@/lib/server/errors";

const REST_URL = (process.env.KV_REST_API_URL ?? "").trim();
const READ_TOKEN = (process.env.KV_REST_API_READ_ONLY_TOKEN ?? "").trim();
const WRITE_TOKEN = (process.env.KV_REST_API_TOKEN ?? "").trim();

function requireEnvValue(name: string, value: string): string {
	if (!value) {
		throw new ServerError(`Missing ${name} environment variable`);
	}
	return value;
}

const url = requireEnvValue("KV_REST_API_URL", REST_URL);

export const redisRead = new Redis({
	url,
	token: requireEnvValue("KV_REST_API_READ_ONLY_TOKEN", READ_TOKEN),
});

export const redisWrite = new Redis({
	url,
	token: requireEnvValue("KV_REST_API_TOKEN", WRITE_TOKEN),
});
