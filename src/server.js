import express from "express";
import "dotenv/config";
import matchRoutes from "./routes/matches.routes.js";
import { Router } from "express";
import { createServer } from "http";
import { attachWebSocketServer } from "./ws/wsServer.js";
import { securityMiddleware } from "./middlewares/security.middleware.js";

const app = express();
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST?.trim() || undefined;
const server = createServer(app);
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    pid: process.pid,
    nodeVersion: process.version,
    environment: process.env.NODE_ENV,
  });
});

app.use(securityMiddleware);

// Attach WebSocket server
const {
  broadcastMatchCreated,
  broadcastCommentaryCreated,
  broadcastScoreUpdated,
} = attachWebSocketServer(server);
app.locals.broadcastMatchCreated = broadcastMatchCreated;
app.locals.broadcastCommentaryCreated = broadcastCommentaryCreated;
app.locals.broadcastScoreUpdated = broadcastScoreUpdated;

// Group all API routes together
const apiRouter = Router();
apiRouter.use("/matches", matchRoutes);
// apiRouter.use("/users", userRoutes);

app.use("/api", apiRouter);

// Keep root check outside /api
app.get("/", (req, res) => {
  res.json({ message: "Express server is running" });
});

const onListening = () => {
  const baseURL =
    !HOST || HOST === "0.0.0.0"
      ? `http://localhost:${PORT}`
      : `http://${HOST}:${PORT}`;
  console.log(`Server is running at ${baseURL}`);
  console.log(
    `WebSocket server is running at ${baseURL.replace("http", "ws")}/ws`,
  );
};

if (HOST) {
  server.listen(PORT, HOST, onListening);
} else {
  server.listen(PORT, onListening);
}
