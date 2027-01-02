import { WebSocket, WebSocketServer } from "ws";
import { wsArcjet } from "../config/arcjet.config.js";

const HEARTBEAT_INTERVAL_MS = 30_000;
const WS_PATH = "/ws";
const UPGRADE_HANDLED = Symbol("wsUpgradeHandled");
const MAX_SUBSCRIPTIONS_PER_SOCKET = 50;

const matchSubcriptions = new Map();

function subscribe(
  socket,
  matchId,
  maxSubscriptions = MAX_SUBSCRIPTIONS_PER_SOCKET,
) {
  if (
    !socket.subscriptions.has(matchId) &&
    socket.subscriptions.size >= maxSubscriptions
  ) {
    return false;
  }

  if (!matchSubcriptions.has(matchId)) {
    matchSubcriptions.set(matchId, new Set());
  }
  matchSubcriptions.get(matchId).add(socket);
  socket.subscriptions.add(matchId);
  return true;
}

function unsubscribe(socket, matchId) {
  if (!matchSubcriptions.has(matchId)) {
    return;
  }
  matchSubcriptions.get(matchId).delete(socket);
  socket.subscriptions.delete(matchId);

  if (matchSubcriptions.get(matchId).size === 0) {
    matchSubcriptions.delete(matchId);
  }
}

function cleanupSubscriptions(socket) {
  for (const matchId of socket.subscriptions) {
    unsubscribe(socket, matchId);
  }
}

function broadcastToMatch(matchId, payload) {
  if (!matchSubcriptions.has(matchId)) {
    return;
  }
  matchSubcriptions.get(matchId).forEach((socket) => {
    sendJsonMessage(socket, payload);
  });
}

function handleMessage(socket, data) {
  let message;
  try {
    message = JSON.parse(data.toString());
  } catch (error) {
    sendJsonMessage(socket, { type: "error", data: "Invalid Payload" });
    return;
  }

  if (
    typeof message !== "object" ||
    message === null ||
    Array.isArray(message)
  ) {
    sendJsonMessage(socket, { type: "error", data: "Invalid Payload" });
    return;
  }

  if (message.type === "subscribe" && Number.isInteger(message.matchId)) {
    if (!subscribe(socket, message.matchId)) {
      sendJsonMessage(socket, {
        type: "error",
        data: "Subscription limit exceeded",
      });
      return;
    }

    sendJsonMessage(socket, {
      type: "subscribed",
      data: { matchId: message.matchId },
    });
    return;
  }

  if (message.type === "unsubscribe" && Number.isInteger(message.matchId)) {
    unsubscribe(socket, message.matchId);
    sendJsonMessage(socket, {
      type: "unsubscribed",
      data: { matchId: message.matchId },
    });
    return;
  }
}

function sendJsonMessage(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastMatchToAll(wss, payload) {
  wss.clients.forEach((client) => {
    sendJsonMessage(client, payload);
  });
}

function rejectUpgrade(socket, statusCode, statusText, message) {
  if (!socket || socket.destroyed || !socket.writable) {
    socket?.destroy();
    return;
  }

  const body = JSON.stringify({ error: message });

  socket.end(
    `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
      "Content-Type: application/json\r\n" +
      `Content-Length: ${Buffer.byteLength(body)}\r\n` +
      "Connection: close\r\n\r\n" +
      body,
  );
}

export function attachWebSocketServer(
  server,
  { arcjetClient = wsArcjet } = {},
) {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024,
  });

  // Handle HTTP upgrade request
  const onUpgrade = async (req, socket, head) => {
    // Prevent duplicate upgrade handling
    if (socket[UPGRADE_HANDLED]) return;

    socket[UPGRADE_HANDLED] = true;

    const pathname = (req.url || "/").split("?")[0];

    // Check WebSocket route
    if (pathname !== WS_PATH) {
      rejectUpgrade(socket, 404, "Not Found", "Not Found");
      return;
    }

    // Track socket disconnection during Arcjet validation
    let disconnected = socket.destroyed;

    const onSocketClose = () => {
      disconnected = true;
    };

    const onSocketError = (error) => {
      disconnected = true;
      console.error("WebSocket upgrade socket error:", error?.message || error);
    };

    const cleanupSocketListeners = () => {
      socket.off("close", onSocketClose);
      socket.off("error", onSocketError);
    };

    socket.on("close", onSocketClose);
    socket.on("error", onSocketError);

    // Arcjet protection
    if (arcjetClient) {
      try {
        const decision = await arcjetClient.protect(req);

        // Client may disconnect while Arcjet is processing
        if (disconnected || socket.destroyed || !socket.writable) {
          cleanupSocketListeners();
          return;
        }

        // Reject denied connections
        if (decision.isDenied()) {
          cleanupSocketListeners();

          const isRateLimit = decision.reason?.isRateLimit?.();

          rejectUpgrade(
            socket,
            isRateLimit ? 429 : 403,
            isRateLimit ? "Too Many Requests" : "Forbidden",
            isRateLimit ? "RateLimit Exceeded" : "Access Denied",
          );

          return;
        }

        // Handle Arcjet errors
        if (decision.isErrored()) {
          rejectUpgrade(
            socket,
            503,
            "Service Unavailable",
            "Service Unavailable",
          );

          return;
        }
      } catch (error) {
        cleanupSocketListeners();

        console.error("Arcjet error:", error?.message || error);

        if (!disconnected && !socket.destroyed && socket.writable) {
          rejectUpgrade(
            socket,
            503,
            "Service Unavailable",
            "Service Unavailable",
          );
        }

        return;
      }
    }

    cleanupSocketListeners();

    // Final socket validation before upgrading
    if (disconnected || socket.destroyed || !socket.writable) {
      return;
    }

    // Upgrade HTTP connection to WebSocket
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.on("error", (error) => {
        console.error("WebSocket client error:", error?.message || error);
      });

      wss.emit("connection", ws, req);
    });
  };

  server.on("upgrade", onUpgrade);

  // Handle new WebSocket connections
  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.subscriptions = new Set();

    // Client responded to ping
    ws.on("pong", () => {
      ws.isAlive = true;
    });

    ws.on("message", (data) => {
      handleMessage(ws, data);
    });

    ws.on("error", () => {
      ws.terminate();
    });

    ws.on("close", () => {
      cleanupSubscriptions(ws);
    });

    // Welcome message
    sendJsonMessage(ws, {
      type: "Welcome",
    });
  });

  // Heartbeat mechanism
  const heartbeatInterval = setInterval(() => {
    wss.clients.forEach((client) => {
      // Client failed to respond to previous ping
      if (client.isAlive === false) {
        return client.terminate();
      }

      // Mark client as potentially dead
      client.isAlive = false;

      // Send ping; pong event will mark it alive
      client.ping();
    });
  }, HEARTBEAT_INTERVAL_MS);

  // Cleanup when WebSocket server closes
  wss.on("close", () => {
    clearInterval(heartbeatInterval);
    server.off("upgrade", onUpgrade);
  });

  // Broadcast match creation to all connected clients
  function broadcastMatchCreated(match) {
    broadcastMatchToAll(wss, {
      type: "match_created",
      data: match,
    });
  }

  function broadcastCommentaryCreated(matchId, comment) {
    broadcastToMatch(matchId, {
      type: `commentary_created_matchId_${matchId}`,
      data: comment,
    });
  }

  function broadcastScoreUpdated(matchId, match) {
    broadcastToMatch(matchId, {
      type: "score_updated",
      data: match,
    });
  }

  return {
    broadcastMatchCreated,
    broadcastCommentaryCreated,
    broadcastScoreUpdated,
  };
}
