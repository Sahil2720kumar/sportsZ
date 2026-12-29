import { WebSocket } from "node:http";
import { WebSocketServer } from "ws";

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

export function attachWebSocketServer(server) {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: 1024 * 1024,
  });

  wss.on("connection", (ws, request) => {
    sendJsonMessage(ws, { type: "Welcome" });

    ws.on("error", (e) => {
      console.error(`ws error on client side ${e}`);
    });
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
