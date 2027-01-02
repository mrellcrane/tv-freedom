import { clearSessionCookie, createSessionCookie, deriveScopedToken, timingSafeEqualStr, verifySession } from "./auth";
import {
  handleGoogleFulfillment,
  handleGoogleOAuthAuthorize,
  handleGoogleOAuthToken,
} from "./google-home";
import { getGooglePhotosFeed, resolvePhotoPlace } from "./google-photos";
import { Env, TvHub } from "./hub";
import { getOverheadPlanes } from "./planes";
import { renderTvHomeHtml, TV_HOME_VERSION } from "./tv-home";
import { ICON_SVG, MANIFEST_JSON, renderAppHtml } from "./ui";
import { getWallpaperFeed } from "./wallpapers";
import { getMinimalWeather } from "./weather";

export { TvHub };

function securityHeaders(contentType: string): HeadersInit {
  return {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
  };
}

async function isAuthorizedFeedRequest(
  request: Request,
  url: URL,
  env: Env,
  scope: string
): Promise<boolean> {
  if (await verifySession(request, env.SESSION_SECRET)) return true;
  if (env.SESSION_SECRET) {
    const k = url.searchParams.get("k") || "";
    const expected = await deriveScopedToken(env.SESSION_SECRET, scope);
    if (k && expected && (await timingSafeEqualStr(k, expected))) return true;
  }
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) {
    const tok = auth.slice(7).trim();
    if (tok && env.DIAG_TOKEN && (await timingSafeEqualStr(tok, env.DIAG_TOKEN))) return true;
    if (tok && env.REMOTE_PASSWORD && (await timingSafeEqualStr(tok, env.REMOTE_PASSWORD))) return true;
  }
  return false;
}

function unauthorizedFeedResponse(): Response {
  return Response.json(
    { ok: false, error: "Unauthorized" },
    {
      status: 401,
      headers: {
        ...securityHeaders("application/json"),
        "Access-Control-Allow-Origin": "https://tv-freedom.local",
      },
    }
  );
}

function formatRetryMessage(retryAfterSec: number): string {
  const mins = Math.max(1, Math.ceil(retryAfterSec / 60));
  return `Too many failed attempts. Try again in ${mins} ${mins === 1 ? "minute" : "minutes"}.`;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const isHttps = url.protocol === "https:";

    // Google Home Cloud-to-Cloud OAuth 2.0 & Smart Home Fulfillment
    if (path === "/google/oauth/authorize") {
      return handleGoogleOAuthAuthorize(request, env);
    }
    if (path === "/google/oauth/token") {
      return handleGoogleOAuthToken(request, env);
    }
    if (path === "/google/fulfillment") {
      return handleGoogleFulfillment(request, env, ctx);
    }

    // Static PWA assets (no sensitive data)
    if (request.method === "GET" && path === "/manifest.json") {
      return new Response(MANIFEST_JSON, {
        headers: { "Content-Type": "application/manifest+json; charset=utf-8", "Cache-Control": "public, max-age=3600" },
      });
    }
    if (request.method === "GET" && path === "/icon.svg") {
      return new Response(ICON_SVG, {
        headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "public, max-age=86400" },
      });
    }

    // Public landscape wallpaper feed (Bing UHD + curated high-res photography; zero sensitive data)
    if (request.method === "GET" && path === "/wallpapers.json") {
      const feed = await getWallpaperFeed();
      return Response.json(feed, {
        headers: {
          "Cache-Control": "public, max-age=3600",
          "X-Content-Type-Options": "nosniff",
          "Access-Control-Allow-Origin": "https://tv-freedom.local",
        },
      });
    }

    // Authenticated minimal weather feed for TV Home Screen (protects saved home city/address)
    if (request.method === "GET" && path === "/weather.json") {
      if (!(await isAuthorizedFeedRequest(request, url, env, "tv-feeds"))) {
        return unauthorizedFeedResponse();
      }
      let cityOverride = url.searchParams.get("city") || "";
      let unitRaw = url.searchParams.get("unit") || "";
      try {
        const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
        const cfgResp = await stub.fetch("https://internal/weather-prefs");
        if (cfgResp.ok) {
          const prefs = (await cfgResp.json()) as { weatherCity?: string; weatherUnit?: string };
          if (!cityOverride && prefs.weatherCity) cityOverride = prefs.weatherCity;
          if (!unitRaw && prefs.weatherUnit) unitRaw = prefs.weatherUnit;
        }
      } catch {
        // Fall back to Cloudflare geo defaults
      }
      const weather = await getMinimalWeather(request, cityOverride, unitRaw || "F");
      return Response.json(weather, {
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Access-Control-Allow-Origin": "https://tv-freedom.local",
        },
      });
    }

    // Authenticated live "Planes Overhead" ADS-B radar feed (protects saved home radar coordinates)
    if (request.method === "GET" && path === "/planes.json") {
      if (!(await isAuthorizedFeedRequest(request, url, env, "tv-feeds"))) {
        return unauthorizedFeedResponse();
      }
      let cityOverride = url.searchParams.get("city") || "";
      try {
        const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
        const cfgResp = await stub.fetch("https://internal/weather-prefs");
        if (cfgResp.ok) {
          const prefs = (await cfgResp.json()) as { weatherCity?: string };
          if (!cityOverride && prefs.weatherCity) cityOverride = prefs.weatherCity;
        }
      } catch {
        // Fall back to Cloudflare geo defaults
      }
      const planes = await getOverheadPlanes(request, cityOverride);
      return Response.json(planes, {
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Access-Control-Allow-Origin": "https://tv-freedom.local",
        },
      });
    }

    // Authenticated personal Google Photos shared album feed (scoped TV HMAC token or iPhone session)
    if (request.method === "GET" && path === "/my-photos.json") {
      if (!(await isAuthorizedFeedRequest(request, url, env, "my-photos"))) {
        return unauthorizedFeedResponse();
      }

      let albumUrl = "";
      try {
        const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
        const cfgResp = await stub.fetch("https://internal/weather-prefs");
        if (cfgResp.ok) {
          const prefs = (await cfgResp.json()) as { photosAlbumUrl?: string };
          if (prefs.photosAlbumUrl) albumUrl = prefs.photosAlbumUrl;
        }
      } catch {
        // ignore
      }
      const forceRefresh = url.searchParams.get("refresh") === "1";
      const feed = await getGooglePhotosFeed(albumUrl, forceRefresh);
      return Response.json(feed, {
        headers: {
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "Access-Control-Allow-Origin": "https://tv-freedom.local",
        },
      });
    }

    // Authenticated on-demand EXIF GPS location lookup for a single Google Photo
    if (request.method === "GET" && path === "/my-photo-meta.json") {
      if (!(await isAuthorizedFeedRequest(request, url, env, "my-photos"))) {
        return unauthorizedFeedResponse();
      }

      const base = url.searchParams.get("u") || "";
      const result = await resolvePhotoPlace(base);
      return Response.json(
        { ok: true, place: result.place, reason: result.reason, retry: result.retry },
        {
          headers: {
            "Cache-Control": result.retry ? "no-store" : "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Allow-Origin": "https://tv-freedom.local",
          },
        }
      );
    }

    // TV display preferences & instant couch actions synced from iPhone remote (zero sensitive data)
    if (request.method === "GET" && path === "/tv-prefs.json") {
      let backdropMode = "landscapes";
      let showPlanes = true;
      let hasPhotosAlbum = false;
      let slideshowPaused = false;
      let tvActionSeq = 0;
      let tvAction = "";
      let sleepTimerEndsAt: number | null = null;
      try {
        const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
        const cfgResp = await stub.fetch("https://internal/weather-prefs");
        if (cfgResp.ok) {
          const prefs = (await cfgResp.json()) as {
            backdropMode?: string;
            showPlanes?: boolean;
            photosAlbumUrl?: string;
            slideshowPaused?: boolean;
            tvActionSeq?: number;
            tvAction?: string;
            sleepTimerEndsAt?: number | null;
          };
          if (prefs.backdropMode) backdropMode = prefs.backdropMode;
          if (typeof prefs.showPlanes === "boolean") showPlanes = prefs.showPlanes;
          hasPhotosAlbum = Boolean(prefs.photosAlbumUrl);
          slideshowPaused = Boolean(prefs.slideshowPaused);
          tvActionSeq = typeof prefs.tvActionSeq === "number" ? prefs.tvActionSeq : 0;
          tvAction = typeof prefs.tvAction === "string" ? prefs.tvAction : "";
          sleepTimerEndsAt =
            typeof prefs.sleepTimerEndsAt === "number" && prefs.sleepTimerEndsAt > Date.now()
              ? prefs.sleepTimerEndsAt
              : null;
        }
      } catch {
        // use defaults
      }
      return Response.json(
        {
          ok: true,
          backdropMode,
          showPlanes,
          hasPhotosAlbum,
          slideshowPaused,
          tvActionSeq,
          tvAction,
          sleepTimerEndsAt,
        },
        {
          headers: {
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Allow-Origin": "https://tv-freedom.local",
          },
        }
      );
    }

    // Main iPhone PWA shell
    if (request.method === "GET" && path === "/") {
      const authed = await verifySession(request, env.SESSION_SECRET);
      return new Response(renderAppHtml(authed), {
        headers: securityHeaders("text/html; charset=utf-8"),
      });
    }

    // Login / Logout (with Durable Object brute-force rate limiting)
    if (request.method === "POST" && path === "/api/login") {
      if (!env.REMOTE_PASSWORD || !env.SESSION_SECRET) {
        return Response.json(
          { ok: false, error: "Server secrets not configured yet" },
          { status: 500, headers: securityHeaders("application/json") }
        );
      }
      const clientIp = (request.headers.get("CF-Connecting-IP") || "unknown").slice(0, 64);
      const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
      try {
        const guardResp = await stub.fetch("https://internal/login-guard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check", ip: clientIp }),
        });
        if (guardResp.ok) {
          const guard = (await guardResp.json()) as { allowed?: boolean; retryAfterSec?: number };
          if (guard.allowed === false) {
            const retrySec = Math.max(1, Math.round(guard.retryAfterSec || 900));
            return Response.json(
              { ok: false, error: formatRetryMessage(retrySec) },
              {
                status: 429,
                headers: {
                  ...securityHeaders("application/json"),
                  "Retry-After": String(retrySec),
                },
              }
            );
          }
        }
      } catch {
        // Fail open only if internal DO storage is temporarily unreachable
      }

      let body: { password?: string };
      try {
        body = (await request.json()) as { password?: string };
      } catch {
        return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400, headers: securityHeaders("application/json") });
      }
      const ok = await timingSafeEqualStr(String(body.password || ""), env.REMOTE_PASSWORD);
      if (!ok) {
        try {
          const failResp = await stub.fetch("https://internal/login-guard", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "fail", ip: clientIp }),
          });
          if (failResp.ok) {
            const res = (await failResp.json()) as { allowed?: boolean; retryAfterSec?: number };
            if (res.allowed === false) {
              const retrySec = Math.max(1, Math.round(res.retryAfterSec || 900));
              return Response.json(
                { ok: false, error: formatRetryMessage(retrySec) },
                {
                  status: 429,
                  headers: {
                    ...securityHeaders("application/json"),
                    "Retry-After": String(retrySec),
                  },
                }
              );
            }
          }
        } catch {
          // ignore
        }
        return Response.json(
          { ok: false, error: "Wrong password" },
          { status: 401, headers: securityHeaders("application/json") }
        );
      }

      try {
        await stub.fetch("https://internal/login-guard", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "success", ip: clientIp }),
        });
      } catch {
        // ignore
      }

      const cookie = await createSessionCookie(env.SESSION_SECRET, isHttps);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          ...securityHeaders("application/json"),
          "Set-Cookie": cookie,
        },
      });
    }

    if (request.method === "POST" && path === "/api/logout") {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          ...securityHeaders("application/json"),
          "Set-Cookie": clearSessionCookie(isHttps),
        },
      });
    }

    // Authenticated cloud-served TV Home Screen HTML (fetched & cached offline by Onn)
    if (request.method === "GET" && path === "/tv-home") {
      const auth = request.headers.get("Authorization") || "";
      if (!auth.startsWith("Bearer ") || !(await timingSafeEqualStr(auth.slice(7).trim(), env.DEVICE_TOKEN))) {
        return new Response("Unauthorized", { status: 401 });
      }
      const [photosToken, feedsToken] = await Promise.all([
        deriveScopedToken(env.SESSION_SECRET, "my-photos"),
        deriveScopedToken(env.SESSION_SECRET, "tv-feeds"),
      ]);
      return new Response(renderTvHomeHtml(url.origin, photosToken, feedsToken), {
        headers: {
          ...securityHeaders("text/html; charset=utf-8"),
          "X-Tv-Home-Version": TV_HOME_VERSION,
        },
      });
    }

    // Onn 4K Plus outbound WebSocket (Bearer DEVICE_TOKEN)
    if (path === "/onn") {
      const auth = request.headers.get("Authorization") || "";
      if (!auth.startsWith("Bearer ") || !(await timingSafeEqualStr(auth.slice(7).trim(), env.DEVICE_TOKEN))) {
        return new Response("Unauthorized", { status: 401 });
      }
      const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
      return stub.fetch(request);
    }

    // Read-only diagnostics, live logs & on-demand TV screenshots
    // Auth: iPhone session cookie, Bearer (DIAG_TOKEN or REMOTE_PASSWORD), or X-Remote-Password
    if (request.method === "GET" && (path === "/api/diag" || path === "/api/screenshot")) {
      let authed = await verifySession(request, env.SESSION_SECRET);
      if (!authed) {
        const auth = request.headers.get("Authorization") || "";
        if (auth.startsWith("Bearer ")) {
          const tok = auth.slice(7).trim();
          if (tok && env.DIAG_TOKEN) {
            authed = await timingSafeEqualStr(tok, env.DIAG_TOKEN);
          }
          if (!authed && tok && env.REMOTE_PASSWORD) {
            authed = await timingSafeEqualStr(tok, env.REMOTE_PASSWORD);
          }
        }
      }
      if (!authed && env.REMOTE_PASSWORD) {
        const pw = request.headers.get("X-Remote-Password") || "";
        if (pw) {
          authed = await timingSafeEqualStr(pw, env.REMOTE_PASSWORD);
        }
      }
      if (!authed) {
        return Response.json(
          { ok: false, error: "Unauthorized" },
          { status: 401, headers: securityHeaders("application/json") }
        );
      }
      const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
      const resp = await stub.fetch(request);
      const ct = resp.headers.get("Content-Type") || "application/json";
      const outHeaders = new Headers(securityHeaders(ct));
      const w = resp.headers.get("X-Screenshot-Width");
      const h = resp.headers.get("X-Screenshot-Height");
      if (w) outHeaders.set("X-Screenshot-Width", w);
      if (h) outHeaders.set("X-Screenshot-Height", h);
      return new Response(resp.body, {
        status: resp.status,
        headers: outHeaders,
      });
    }

    // Jellyfin quick-play & search endpoints (iPhone session cookie OR Bearer REMOTE_PASSWORD for Siri Shortcuts)
    if (path.startsWith("/api/jellyfin/")) {
      let authed = await verifySession(request, env.SESSION_SECRET);
      if (!authed && env.REMOTE_PASSWORD) {
        const auth = request.headers.get("Authorization") || "";
        if (auth.startsWith("Bearer ")) {
          const tok = auth.slice(7).trim();
          if (tok) authed = await timingSafeEqualStr(tok, env.REMOTE_PASSWORD);
        }
      }
      if (!authed) {
        return Response.json(
          { ok: false, error: "Unauthorized" },
          { status: 401, headers: securityHeaders("application/json") }
        );
      }
      const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
      const resp = await stub.fetch(request);
      return new Response(resp.body, {
        status: resp.status,
        headers: securityHeaders("application/json"),
      });
    }

    // All other /api/* endpoints require valid iPhone session cookie
    if (path.startsWith("/api/")) {
      const authed = await verifySession(request, env.SESSION_SECRET);
      if (!authed) {
        return Response.json(
          { ok: false, error: "Unauthorized" },
          { status: 401, headers: securityHeaders("application/json") }
        );
      }
      const stub = env.TV_HUB.get(env.TV_HUB.idFromName("living-room"));
      return stub.fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  },
};
