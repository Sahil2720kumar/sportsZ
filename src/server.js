import express from "express";
import dotenv from "dotenv";
import matchRoutes from "./routes/matches.routes.js";
import { Router } from "express";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 8080;

app.use(express.json());

// Group all API routes together
const apiRouter = Router();
apiRouter.use("/matches", matchRoutes);
// apiRouter.use("/users", userRoutes);

app.use("/api", apiRouter);

// Keep root and health checks outside /api
app.get("/", (req, res) => {
  res.json({ message: "Express server is running" });
});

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

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
});
