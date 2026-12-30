import WebSocket from "ws";

const TOTAL_CONNECTIONS = 10;

for (let i = 1; i <= TOTAL_CONNECTIONS; i++) {
  const ws = new WebSocket("ws://localhost:8080/ws");

  ws.on("open", () => {
    console.log(`${i}: Connected`);
  });

  ws.on("close", (code, reason) => {
    console.log(`${i}: Closed - ${code} ${reason}`);
  });

  ws.on("error", (err) => {
    console.log(`${i}: Error - ${err.message}`);
  });
}
