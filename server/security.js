// Request guards for the local backend.
// The API can run shell commands and modify files, so it must never be
// reachable from other machines or driven by arbitrary web pages.

export const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
export const LOOPBACK_BIND = '127.0.0.1';

function hostnameOf(hostHeader) {
  if (!hostHeader) return '';
  // IPv6 literal: "[::1]:3001"
  if (hostHeader.startsWith('[')) {
    const end = hostHeader.indexOf(']');
    return end === -1 ? '' : hostHeader.slice(0, end + 1).toLowerCase();
  }
  return hostHeader.split(':')[0].toLowerCase();
}

export function buildAllowedOrigins(port, extra = process.env.NEMESIS_ALLOWED_ORIGINS) {
  const ports = new Set([String(port), '5173']);
  const origins = new Set();
  for (const p of ports) {
    for (const h of LOOPBACK_HOSTS) origins.add(`http://${h}:${p}`);
  }
  if (extra) {
    for (const o of extra.split(',').map(s => s.trim()).filter(Boolean)) origins.add(o);
  }
  return origins;
}

/**
 * Returns null when the request is acceptable, otherwise a reason string.
 */
export function checkRequest(headers, allowedOrigins, req = {}) {
  // The sandboxed live-preview iframe has an opaque ("null") origin; let it read
  // static workspace assets (GET/HEAD /workspace-preview/*) but nothing else.
  const isPreviewAsset =
    headers.origin === 'null' &&
    ['GET', 'HEAD'].includes(req.method) &&
    typeof req.path === 'string' && req.path.startsWith('/workspace-preview/');

  // DNS-rebinding protection: only loopback Host headers are served.
  if (!LOOPBACK_HOSTS.has(hostnameOf(headers.host))) {
    return 'Host not allowed';
  }
  // Cross-origin browser requests must come from a known origin.
  const origin = headers.origin;
  if (origin && !allowedOrigins.has(origin) && !isPreviewAsset) {
    return 'Origin not allowed';
  }
  // Requests that carry no Origin (e.g. <img src>, navigations) still announce
  // themselves via Fetch Metadata: block anything initiated by another site.
  const site = headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'same-site' && site !== 'none') {
    if (!(origin && allowedOrigins.has(origin)) && !isPreviewAsset) return 'Cross-site request blocked';
  }
  return null;
}

export function localOnlyGuard(allowedOrigins) {
  return (req, res, next) => {
    const reason = checkRequest(req.headers, allowedOrigins, { method: req.method, path: req.path });
    if (reason) return res.status(403).json({ success: false, error: reason });
    next();
  };
}
