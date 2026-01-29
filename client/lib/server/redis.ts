import "server-only";

import { Redis } from "@upstash/redis";
import { ServerError } from "@/lib/server/errors";

const REST_URL = (process.env.KV_REST_API_URL ?? "").trim();
const READ_TOKEN = (process.env.KV_REST_API_READ_ONLY_TOKEN ?? "").trim();
const WRITE_TOKEN = (process.env.KV_REST_API_TOKEN ?? "").trim();
const KV_DEBUG = (process.env.KV_DEBUG ?? "").trim();

function logDebug(message: string) {
	if (!KV_DEBUG || KV_DEBUG === "0" || KV_DEBUG.toLowerCase() === "false") {
		return;
	}
	console.info(`[KV DEBUG] ${message}`);
}

function requireEnvValue(name: string, value: string): string {
	if (!value) {
		throw new ServerError(`Missing ${name} environment variable`);
	}
	return value;
}

const url = requireEnvValue("KV_REST_API_URL", REST_URL);

try {
	const host = new URL(url).host;
	logDebug(`Using KV REST host: ${host}`);
} catch {
	logDebug("KV_REST_API_URL is not a valid URL");
}

logDebug(`Read token present: ${Boolean(READ_TOKEN)}`);
logDebug(`Write token present: ${Boolean(WRITE_TOKEN)}`);

export const redisRead = new Redis({
	url,
	token: requireEnvValue("KV_REST_API_READ_ONLY_TOKEN", READ_TOKEN),
});

export const redisWrite = new Redis({
	url,
	token: requireEnvValue("KV_REST_API_TOKEN", WRITE_TOKEN),
});
