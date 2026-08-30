import { appendFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

const expectedCommit = process.env.EXPECTED_GAME_COMMIT?.toLowerCase();
const statusUrl = process.env.DEPLOYMENT_STATUS_URL;
const timeoutMs = parsePositiveInteger(
  process.env.DEPLOYMENT_WAIT_TIMEOUT_MS,
  20 * 60 * 1_000,
  "DEPLOYMENT_WAIT_TIMEOUT_MS",
);
const intervalMs = parsePositiveInteger(
  process.env.DEPLOYMENT_WAIT_INTERVAL_MS,
  10_000,
  "DEPLOYMENT_WAIT_INTERVAL_MS",
);

if (!expectedCommit || !/^[0-9a-f]{40}$/.test(expectedCommit)) {
  throw new Error("EXPECTED_GAME_COMMIT must be a full 40-character Git commit SHA.");
}
if (!statusUrl) {
  throw new Error("DEPLOYMENT_STATUS_URL is not configured in the GitHub environment.");
}

let parsedStatusUrl;
try {
  parsedStatusUrl = new URL(statusUrl);
} catch (error) {
  throw new Error("DEPLOYMENT_STATUS_URL is not a valid URL.", { cause: error });
}
if (parsedStatusUrl.protocol !== "https:") {
  throw new Error("DEPLOYMENT_STATUS_URL must use HTTPS.");
}

const deadline = Date.now() + timeoutMs;
let attempt = 0;
let lastObservation = "no successful response";

while (Date.now() < deadline) {
  attempt += 1;
  const requestUrl = new URL(parsedStatusUrl);
  requestUrl.searchParams.set("expected", expectedCommit.slice(0, 12));
  requestUrl.searchParams.set("attempt", String(attempt));

  try {
    const response = await fetch(requestUrl, {
      cache: "no-store",
      headers: { "cache-control": "no-cache" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      lastObservation = `HTTP ${response.status}`;
    } else {
      const deployment = await response.json();
      const deployedCommit = String(deployment.gameCommit ?? "").toLowerCase();
      lastObservation = deployedCommit || "response did not contain gameCommit";
      if (deployedCommit === expectedCommit) {
        const message = `Game commit ${expectedCommit} is live at ${parsedStatusUrl}.`;
        console.log(message);
        if (process.env.GITHUB_STEP_SUMMARY) {
          await appendFile(process.env.GITHUB_STEP_SUMMARY, `${message}\n`, "utf8");
        }
        process.exit(0);
      }
    }
  } catch (error) {
    lastObservation = error instanceof Error ? error.message : String(error);
  }

  console.log(`Waiting for ${expectedCommit.slice(0, 12)}; observed ${lastObservation}.`);
  await delay(intervalMs);
}

throw new Error(
  `Timed out waiting for ${expectedCommit} at ${parsedStatusUrl}. Last observation: ${lastObservation}.`,
);

function parsePositiveInteger(rawValue, defaultValue, name) {
  if (rawValue === undefined || rawValue === "") return defaultValue;
  const value = Number(rawValue);
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return value;
}
