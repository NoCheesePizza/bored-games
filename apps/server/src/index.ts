import { createGameServer } from "@bored/server";
import { games } from "./games.js";

const list = (value: string | undefined) => value?.split(",").map((item) => item.trim()).filter(Boolean);

/** Comma-separated game ids. Leave it unset to run everything. */
const enabled = list(process.env.ENABLED_GAMES);
const unknown = enabled?.filter((id) => !games.some((game) => game.id === id)) ?? [];
if (unknown.length > 0) console.warn(`ENABLED_GAMES has unknown games: ${unknown.join(", ")}`);

const running = enabled ? games.filter((game) => enabled.includes(game.id)) : games;
/** Comma-separated sites allowed to connect. Leave it unset to allow any. */
const origins = list(process.env.ORIGINS) ?? "*";

const server = createGameServer({ games: running, origins, version: process.env.SOURCE_VERSION });
void server.listen(Number(process.env.PORT ?? 8080)).then((port) => {
  console.log(`Listening on ${port} with ${running.map((game) => game.name).join(", ") || "no games"}`);
});

// Render asks the server to stop before restarting it. Everyone gets a final save first.
process.on("SIGTERM", () => void server.close().then(() => process.exit()));
