import { httpArcjet } from "../config/arcjet.config.js";

export function createSecurityMiddleware(arcjetClient = httpArcjet) {
  return async (req, res, next) => {
    if (!arcjetClient) {
      return next();
    }
    try {
      const decision = await arcjetClient.protect(req, {
        requested: 1,
      });
      if (decision.isDenied()) {
        if (decision.reason.isRateLimit()) {
          return res.status(429).json({
            error: "Too many requests, please try again later",
          });
        }
        if (decision.reason.isBot()) {
          return res.status(403).json({
            error: "Unauthorized Access ",
          });
        }
        return res.status(403).json({
          error: "Forbidden",
        });
      }
      if (decision.isErrored()) {
        console.error("Arcjet middleware decision error:", decision.reason?.message);
        return res.status(503).json({
          error: "Service Unavailable",
        });
      }
      return next();
    } catch (error) {
      console.error("Arcject middleware error: ", error);
      return res.status(503).json({
        error: "Service Unavailable",
      });
    }
  };
}

export const securityMiddleware = createSecurityMiddleware();
