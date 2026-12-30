import { httpArcjet } from "../config/arcjet.config.js";

export const securityMiddleware = async (req, res, next) => {
  if (!httpArcjet) {
    return next();
  }
  try {
    const decision = await httpArcjet.protect(req, {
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
    return next();
  } catch (error) {
    console.error("Arcject middleware error: ", error);
    return res.status(503).json({
      error: "Service Unavailable",
    });
  }
};
