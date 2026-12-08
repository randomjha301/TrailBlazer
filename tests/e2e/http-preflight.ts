import type { FullConfig } from "@playwright/test";

export default async function httpPreflight(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("Playwright requires a base URL for its HTTP check.");

  const url = new URL("/", baseURL);
  let response: Response;
  try {
    response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) });
  } catch (error) {
    throw new Error(`Playwright could not connect to ${url.origin} over HTTP. Check the server and port before running browser tests.`, { cause: error });
  }

  await response.body?.cancel();
  if (!response.ok) {
    throw new Error(`Playwright HTTP check for ${url.origin} returned ${response.status}.`);
  }
  console.log(`Playwright HTTP check passed for ${url.origin} (${response.status}).`);
}
