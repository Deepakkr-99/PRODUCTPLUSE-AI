// Lightweight security headers (zero extra dependencies)
const securityHeaders = (req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-XSS-Protection", "0");
    res.removeHeader("X-Powered-By");
    next();
};

// Simple in-memory rate limiter for auth and upload routes
const createRateLimiter = ({ windowMs, max, message }) => {
    const hits = new Map();

    // Periodically clean up expired entries so memory stays small
    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits.entries()) {
            if (entry.resetAt <= now) {
                hits.delete(key);
            }
        }
    }, windowMs);

    if (typeof cleanupTimer.unref === "function") {
        cleanupTimer.unref();
    }

    return (req, res, next) => {
        const key = req.ip || req.socket?.remoteAddress || "unknown";
        const now = Date.now();
        let entry = hits.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(key, entry);
        }

        entry.count += 1;

        if (entry.count > max) {
            const retryAfterSeconds = Math.ceil((entry.resetAt - now) / 1000);
            res.setHeader("Retry-After", String(retryAfterSeconds));
            return res.status(429).json({
                message: message || "Too many requests. Please try again later."
            });
        }

        next();
    };
};

module.exports = {
    securityHeaders,
    createRateLimiter
};
