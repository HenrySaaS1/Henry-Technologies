// Feed these functions the current database record, never a request body or a UI preset.
export function locoProfile(user) {
  if (user.slug !== "loco") return {};
  return { role: user.role === "ADMIN" ? "ADMIN" : "USER" };
}

export function sessionMatches(user, auth, requestedSlug) {
  if (!user || !auth?.userId || auth.userId !== user.id) return false;
  if (requestedSlug && requestedSlug !== user.slug) return false;
  if (auth.tenantSlug && auth.tenantSlug !== user.slug) return false;
  // The existing login signs a tenant claim. Old unscoped Loco sessions must log in again.
  return user.slug !== "loco" || auth.tenantSlug === "loco";
}

export function locoAdmin(user) {
  return user?.slug === "loco" && user.role === "ADMIN";
}

// For the future Loco file router. Query by BOTH the supplied resource ID and
// req.account.slug; authorization alone does not establish record ownership.
export function requireLocoAdmin(req, res, next) {
  if (!req.account) return res.status(401).json({ ok: false, code: "SIGN_IN_REQUIRED" });
  if (!locoAdmin(req.account)) return res.status(403).json({ ok: false, code: "LOCO_ADMIN_REQUIRED" });
  return next();
}
