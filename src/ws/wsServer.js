import { WebSocket, WebSocketServer } from "ws";
import { wsArcjet } from "../config/arcjet.config.js";

const HEARTBEAT_INTERVAL_MS = 30_000;

function sendJsonMessage(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastMessage(wss, payload) {
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      sendJsonMessage(client, payload);
    }
  });
}

export function attachWebSocketServer(
  server,
  { arcjetClient = wsArcjet } = {},
) {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: 1024 * 1024,
  });

  wss.on("connection", async (ws, req) => {
    ws.on("error", (e) => {
      console.error(`ws error on client side ${e}`);
    });

    if (arcjetClient) {
      try {
        const decision = await arcjetClient.protect(req);
        if (decision.isDenied()) {
          const code = decision.reason.isRateLimit() ? 1013 : 1008;
          const reason = decision.reason.isRateLimit()
            ? "RateLimit Exceeded"
            : "Access Denied";
          ws.close(code, reason);
          return;
        }
        if (decision.isErrored()) {
          console.error("ws connection blocked:", decision.reason?.message);
          ws.close(1008, "Access Denied");
          return;
        }
      } catch (error) {
        console.error("ws connection blocked");
        ws.close(1008, "Access Denied");
        return;
      }
    }

    ws.isAlive = true;
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    sendJsonMessage(ws, { type: "Welcome" });
  });

  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      if (client.isAlive === false) {
        return client.terminate();
      }
      client.isAlive = false;
      client.ping();
    });
  }, HEARTBEAT_INTERVAL_MS);

  wss.on("close", () => {
    clearInterval(heartbeatInterval);
  });

  //broadcast to all connected user
  function broadcastMatchCreated(match) {
    broadcastMessage(wss, {
      type: "match_created",
      match,
    });
  }

  return { broadcastMatchCreated };
}
