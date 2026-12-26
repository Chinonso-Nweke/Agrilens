// Small in-memory rate limiter (per client IP). Good enough for one server instance.
function rateLimit({ windowMs, max, message }) {
  const hits = new Map();

  // Forget expired entries so the map cannot grow forever.
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, rec] of hits) if (rec.reset <= now) hits.delete(key);
  }, Math.max(windowMs, 1000));
  timer.unref();

  return (req, res, next) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    let rec = hits.get(key);
    if (!rec || rec.reset <= now) {
      rec = { count: 0, reset: now + windowMs };
      hits.set(key, rec);
    }
    rec.count += 1;
    if (rec.count > max) {
      res.set("Retry-After", String(Math.ceil((rec.reset - now) / 1000)));
      return res
        .status(429)
        .json({ error: message || "Too many attempts. Please wait a few minutes and try again." });
    }
    next();
  };
}

module.exports = { rateLimit };
