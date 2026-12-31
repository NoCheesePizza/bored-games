import { GameClient } from "@bored/client";
import { GameApp } from "@bored/ui";
import "@bored/ui/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { games } from "./games.js";

const client = new GameClient({
  // Without VITE_SERVER_URL, use the same computer, which also works from a phone on the same Wi-Fi.
  url: import.meta.env.VITE_SERVER_URL ?? `http://${location.hostname}:8080`,
  // Open ?player=2 in another tab to test with two players in one browser.
  profile: new URLSearchParams(location.search).get("player") ?? "default",
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <GameApp client={client} games={games} />
  </StrictMode>,
);
