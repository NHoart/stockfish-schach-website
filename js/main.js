/**
 * main.js – verbindet Regeln (game.js), Oberfläche (ui.js) und Engine (engine.js).
 *
 * Ablauf:
 *   Seite lädt -> Engine starten -> Brett anzeigen
 *   Spieler zieht -> Regeln prüfen -> Engine zieht automatisch, wenn sie am Zug ist
 *   Während die Engine rechnet, ist das Brett gesperrt (keine Doppelstarts).
 */

import { ServerEngine, StockfishEngine, EngineBusyError, clampDepth } from "./engine.js";
import { ChessGame, WHITE, BLACK, opponent } from "./game.js";
import { GameView } from "./ui.js";

const DEFAULT_DEPTH = 18;

/** Nur auf diesen Hosts läuft server.ps1 mit der Stockfish-EXE und /api/… */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function hasLocalEngineServer() {
  return LOCAL_HOSTS.has(location.hostname);
}

const state = {
  engineColor: BLACK,
  playerColor: WHITE,
  depth: DEFAULT_DEPTH,
  thinking: false,
  pendingPromotion: false,
  ready: false,
  engineInfo: null,
  engineName: null,
  enginePath: "",
  engineSource: null,
  engineNotice: null,
  generation: 0,
  error: null,
};

const game = new ChessGame();

/** Wird beim Start gesetzt: die EXE vom Server oder die eingebaute WASM-Engine. */
let engine = null;

const view = new GameView({
  onMove: handleBoardMove,
  onNewGame: () => startNewGame(),
  onUndo: () => undoMove(),
  onSideChange: (engineColor) => setEngineColor(engineColor),
  onDepthChange: (depth) => setDepth(depth),
});

/** Alles, was die Oberfläche zum Zeichnen braucht. */
function snapshot() {
  return {
    fen: game.fen,
    turn: game.turn,
    playerColor: state.playerColor,
    engineColor: state.engineColor,
    lastMove: game.lastMove,
    checkSquare: game.checkSquare(),
    matedKing: game.matedKingSquare(),
    status: game.status(),
    movePairs: game.movePairs(),
    moveCount: game.moveCount,
    dests: game.destsFor(state.playerColor),
    canUndo: game.hasPlayerMove(state.playerColor),
    depth: state.depth,
    thinking: state.thinking,
    pendingPromotion: state.pendingPromotion,
    ready: state.ready,
    engineInfo: state.engineInfo,
    engineName: state.engineName,
    enginePath: state.enginePath,
    engineSource: state.engineSource,
    engineNotice: state.engineNotice,
    error: state.error,
  };
}

function refresh() {
  view.render(snapshot());
}

/* ---------------- Engine-Zug ---------------- */

function parseUciMove(uci) {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!match) return null;
  return { from: match[1], to: match[2], promotion: match[3] };
}

async function playEngineMove() {
  if (!engine || !state.ready || state.thinking || state.error) return;
  if (game.status().over) return;
  if (game.turn !== state.engineColor) return;

  const generation = state.generation;
  state.thinking = true;
  refresh();

  try {
    const uci = await engine.search(game.fen, state.depth, {
      onInfo: (info) => {
        if (generation !== state.generation) return;
        state.engineInfo = info;
        view.updateEngineInfo(info, state.depth, state.engineColor);
      },
    });

    if (generation !== state.generation) return;
    state.engineInfo = null;

    const move = parseUciMove(uci);
    if (!move) return;

    game.play(move);
  } catch (error) {
    if (error instanceof EngineBusyError) return;
    // Nach „Neue Partie“/„Zug zurücknehmen“ gehört der Fehler zur alten Suche.
    if (generation !== state.generation) return;
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    if (generation === state.generation) {
      state.thinking = false;
      refresh();
    }
  }
}

/* ---------------- Spielerzüge ---------------- */

async function handleBoardMove(from, to) {
  if (!state.ready || state.thinking || state.pendingPromotion) {
    refresh();
    return;
  }
  if (game.turn !== state.playerColor || game.status().over) {
    refresh();
    return;
  }

  const candidates = game.movesFrom(from).filter((move) => move.to === to);
  if (candidates.length === 0) {
    refresh();
    return;
  }

  let promotion;
  if (candidates.some((move) => move.promotion)) {
    state.pendingPromotion = true;
    refresh();
    promotion = await view.askPromotion(state.playerColor);
    state.pendingPromotion = false;
    if (!promotion) {
      refresh();
      return;
    }
  }

  const move = game.play({ from, to, promotion });
  if (!move) {
    refresh();
    return;
  }

  state.engineInfo = null;
  refresh();
  void playEngineMove();
}

/* ---------------- Steuerung ---------------- */

async function startNewGame() {
  state.generation += 1;
  const generation = state.generation;
  state.error = null;
  view.cancelPromotion();

  if (state.thinking && engine) {
    state.thinking = false;
    await engine.stop();
  }
  if (generation !== state.generation) return;

  game.reset();
  state.engineInfo = null;
  state.pendingPromotion = false;
  refresh();
  void playEngineMove();
}

async function undoMove() {
  const history = game.historyVerbose();

  // Letzten eigenen Halbzug suchen; alles danach (Antwort der Engine) fällt mit weg.
  let playerPlyIndex = -1;
  for (let i = history.length - 1; i >= 0; i -= 1) {
    if (history[i].color === state.playerColor) {
      playerPlyIndex = i;
      break;
    }
  }
  if (playerPlyIndex < 0) return;

  state.generation += 1;
  const generation = state.generation;
  view.cancelPromotion();

  if (state.thinking && engine) {
    state.thinking = false;
    await engine.stop();
  }
  if (generation !== state.generation) return;

  const pliesToRemove = game.moveCount - playerPlyIndex;
  for (let i = 0; i < pliesToRemove; i += 1) game.undo();

  state.engineInfo = null;
  refresh();
}

function setEngineColor(engineColor) {
  if (engineColor !== WHITE && engineColor !== BLACK) return;
  if (engineColor === state.engineColor) return;

  state.engineColor = engineColor;
  state.playerColor = opponent(engineColor);
  void startNewGame();
}

function setDepth(depth) {
  const next = clampDepth(depth);
  if (next === state.depth) return;
  state.depth = next;
  refresh();
}

/* ---------------- Start ---------------- */

/**
 * Bevorzugt die Stockfish-EXE des lokalen Servers. Ist sie nicht vorhanden
 * (oder läuft die Seite ohne server.ps1), wird die eingebaute
 * WebAssembly-Version verwendet.
 *
 * Auf einem öffentlichen Host (z. B. Freebuff Sites) gibt es weder server.ps1
 * noch /api/…; dort wird die WebAssembly-Engine direkt gestartet. Der frühere
 * Versuch über ServerEngine würde nur einen irreführenden HTTP-404-Hinweis
 * erzeugen.
 */
async function createEngine() {
  if (!hasLocalEngineServer()) {
    const wasm = new StockfishEngine();
    await wasm.init();
    return { engine: wasm, source: "wasm", name: "Stockfish 19", path: "", notice: null };
  }

  const server = new ServerEngine();

  try {
    await server.init();
    return { engine: server, source: "exe", name: server.name, path: server.path, notice: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    // 404 = es gibt gar keine lokale /api/-Schnittstelle (z. B. statisch
    // gehostet). Dann ist WebAssembly der normale Weg, keine Fehlermeldung.
    const noLocalApi = Boolean(error && error.status === 404);
    if (noLocalApi) {
      console.info("Keine lokale Engine-Schnittstelle, nutze WebAssembly.");
    } else {
      console.info("Stockfish-EXE nicht verfügbar, nutze WebAssembly:", reason);
    }

    const wasm = new StockfishEngine();
    await wasm.init();

    return {
      engine: wasm,
      source: "wasm",
      name: "Stockfish 19",
      path: "",
      notice: noLocalApi
        ? null
        : `Die Stockfish-EXE konnte nicht verwendet werden: ${reason} Es läuft die eingebaute WebAssembly-Version.`,
    };
  }
}

async function start() {
  view.mountBoard(snapshot());
  refresh();

  try {
    const setup = await createEngine();
    engine = setup.engine;
    state.engineName = setup.name;
    state.enginePath = setup.path;
    state.engineSource = setup.source;
    state.engineNotice = setup.notice;
    state.ready = true;
    state.error = null;
    refresh();
    void playEngineMove();
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
    refresh();
  }
}

window.addEventListener("beforeunload", () => engine?.terminate());

start().catch((error) => {
  state.error = error instanceof Error ? error.message : String(error);
  refresh();
});
