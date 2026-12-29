import { rateLimit } from "express-rate-limit";

const unavailable = { ok: false, code: "CAPTCHA_UNAVAILABLE",
  message: "Verification is temporarily unavailable. Please try again later." };

function config(env) {
  const siteKey = env.TURNSTILE_SITE_KEY?.trim();
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  const hosts = (env.TURNSTILE_HOSTNAMES || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  if (!siteKey || !secret || !hosts.length) return null;
  const testKey = /^[123]x0{15,}/;
  if (testKey.test(siteKey) || testKey.test(secret)) return null;
  return { siteKey, secret, hosts };
}

export function captchaConfig(_req, res) {
  res.set("Cache-Control", "no-store");
  const settings = config(process.env);
  if (!settings) return res.status(503).json(unavailable);
  return res.json({ ok: true, siteKey: settings.siteKey });
}

export function verifyCaptcha(action, env = process.env, request = fetch) {
  return async (req, res, next) => {
    const settings = config(env);
    if (!settings) return res.status(503).json(unavailable);
    const token = req.body?.captchaToken;
    const reject = () => res.status(400).json({ ok:false, code:"CAPTCHA_FAILED",
      message: "Please complete the verification again." });
    if (typeof token !== "string" || !token.trim() || token.length > 2048) return reject();
    try {
      const response = await request("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST", signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({ secret: settings.secret, response: token }),
      });
      if (!response.ok) return res.status(503).json(unavailable);
      const result = await response.json();
      if (result.success !== true || result.action !== action ||
          !settings.hosts.includes(result.hostname?.toLowerCase())) return reject();
    } catch {
      return res.status(503).json(unavailable);
    }
    return next();
  };
}

export function protectAuth(action) {
  return [rateLimit({
    windowMs: 10 * 60_000, limit: action === "register" ? 15 : 60,
    skipSuccessfulRequests: action === "login", standardHeaders: "draft-7", legacyHeaders: false,
    message: { ok:false, message: "Too many attempts. Please try again in 10 minutes." },
  }), verifyCaptcha(action)];
}
