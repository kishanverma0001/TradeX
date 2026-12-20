// The HTML can still load after Vite has lost its optimized React modules.
// Verify the transformed entry and the exact dependency URLs it imports.
async function checkWebModules(web: string, html: string) {
  const entry = html
    .match(/<script\b[^>]*\bsrc="(\/(?!\/)[^"]+)"[^>]*>/g)
    ?.find(
      (tag) => tag.includes('type="module"') && !tag.includes("/@vite/client"),
    )
    ?.match(/src="([^"]+)"/)?.[1];
  if (!entry) throw new Error("TradeX is missing the web entry script.");
  async function readModule(path: string) {
    const target = new URL(path, web);
    if (target.origin !== new URL(web).origin)
      throw new Error("Unexpected module origin.");
    const response = await fetch(target.href, {
      signal: AbortSignal.timeout(5000),
      redirect: "manual",
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.includes("javascript")
    ) {
      throw new Error(
        `TradeX could not load its JavaScript (HTTP ${response.status}). Restart the web server and reload the page.`,
      );
    }
    return response.text();
  }
  const source = await readModule(entry);
  const imports = source.matchAll(
    /\bfrom\s*["'](\/(?!\/)[^"']*\/deps\/[^"']+\.js(?:\?[^"']*)?)["']/g,
  );
  const paths = new Set(Array.from(imports, (match) => match[1]));
  await Promise.all(Array.from(paths, readModule));
}

// A refused connection means a service can be started. A timeout, a broken
// server or an unrelated listener should never trigger another copy.
async function running(url: string, service: "api" | "web") {
  let response: Response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      redirect: "manual",
    });
  } catch (error) {
    const cause = (error as { cause?: NodeJS.ErrnoException }).cause;
    if (cause?.code === "ECONNREFUSED") return false;
    throw new Error(
      `Could not check ${url}. Check the existing listener and try again.`,
    );
  }
  if (service === "api" && response.headers.get("X-TradeX-Service") === "api") {
    if (response.ok && (await response.json()).status === "ok") return true;
    throw new Error(
      "TradeX API is running but its database check failed. Check npm run db:local and DATABASE_URL.",
    );
  }
  if (service === "web" && response.ok) {
    const html = await response.text();
    if (html.includes('name="application-name" content="TradeX"')) {
      await checkWebModules(url, html);
      return true;
    }
  }
  throw new Error(
    `Port ${new URL(url).port} is in use by an unrecognized service. No processes were stopped.`,
  );
}

export async function missingServices(web: string, api: string) {
  const [hasApi, hasWeb] = await Promise.all([
    running(api + "/api/v1/health", "api"),
    running(web, "web"),
  ]);
  const missing: string[] = [];
  if (!hasApi) missing.push("api");
  if (!hasWeb) missing.push("web");
  return missing;
}
