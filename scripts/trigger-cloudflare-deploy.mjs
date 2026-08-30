import { appendFile } from "node:fs/promises";

const hookUrl = process.env.CLOUDFLARE_PAGES_DEPLOY_HOOK;
if (!hookUrl) {
  throw new Error(
    "CLOUDFLARE_PAGES_DEPLOY_HOOK is not configured in the GitHub environment.",
  );
}

let parsedHookUrl;
try {
  parsedHookUrl = new URL(hookUrl);
} catch (error) {
  throw new Error("CLOUDFLARE_PAGES_DEPLOY_HOOK is not a valid URL.", { cause: error });
}
if (parsedHookUrl.protocol !== "https:") {
  throw new Error("The Cloudflare deploy hook must use HTTPS.");
}

const response = await fetch(parsedHookUrl, {
  method: "POST",
  redirect: "error",
  signal: AbortSignal.timeout(30_000),
});
const responseText = await response.text();

let payload;
if (responseText) {
  try {
    payload = JSON.parse(responseText);
  } catch {
    payload = undefined;
  }
}

if (!response.ok || payload?.success === false) {
  const detail = payload?.errors?.map((error) => error.message).join("; ") || responseText;
  throw new Error(
    `Cloudflare rejected the deploy hook (${response.status})${detail ? `: ${detail}` : "."}`,
  );
}

const buildId = payload?.result?.build_uuid ?? payload?.result?.id;
const alreadyExists = payload?.result?.already_exists;
const summary = [
  "Cloudflare accepted the deploy request.",
  buildId ? `Build ID: ${buildId}.` : undefined,
  alreadyExists === true ? "An existing pending build was reused." : undefined,
]
  .filter(Boolean)
  .join(" ");

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`, "utf8");
}
