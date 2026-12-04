/**
 * engine.js – Anbindung an Stockfish.
 *
 * Zwei Wege mit derselben Schnittstelle (init / search / stop / terminate):
 *
 *   ServerEngine    – die Stockfish-EXE aus dem Desktop-Ordner. server.ps1 startet
 *                     sie als Kindprozess und spricht UCI; die Seite fragt über
 *                     /api/engine, /api/search und /api/stop nach (Standard).
 *   StockfishEngine – die eingebaute WebAssembly-Version im Web Worker, die nur
 *                     benutzt wird, wenn keine EXE verfügbar ist.
 *
 * Diese Datei kennt weder Schachregeln noch DOM. UCI:
 *
 *   "uci"              -> "uciok"
 *   "isready"          -> "readyok"
 *   "position fen ..." -> "info ..." Zeilen
 *   "go depth 18"      -> "bestmove e2e4"
 *
 * Es kann immer nur eine Suche laufen.
 */

/** Pfad der Engine relativ zu index.html. */
const ENGINE_URL = "engine/stockfish-19-lite-single.js";

/** Wird geworfen, wenn eine Suche gestartet wird, während schon eine läuft. */
export class EngineBusyError extends Error {
  constructor(message = "Die Engine rechnet bereits.") {
    super(message);
    this.name = "EngineBusyError";
  }
}

/** Begrenzt eine Suchtiefe auf den sinnvollen Bereich 1–30. */
export function clampDepth(depth) {
  const value = Math.round(Number(depth));
  if (!Number.isFinite(value)) return 18;
  return Math.min(30, Math.max(1, value));
}

/**
 * Liest die für die Anzeige nötigen Werte (Tiefe, Knoten, Bewertung) aus einer
 * UCI-`info`-Zeile. Rückgabe: null für Zeilen ohne Tiefe/Bewertung
 * (z. B. "info string ..." beim Start der Engine).
 */
function parseInfoLine(line) {
  const tokens = line.split(" ");
  const info = { depth: 0, nodes: 0, scoreType: null, scoreValue: 0 };

  for (let i = 1; i < tokens.length; i += 1) {
    switch (tokens[i]) {
      case "depth":
        info.depth = Number(tokens[(i += 1)]);
        break;
      case "nodes":
        info.nodes = Number(tokens[(i += 1)]);
        break;
      case "score":
        info.scoreType = tokens[(i += 1)];
        info.scoreValue = Number(tokens[(i += 1)]);
        break;
      case "string":
        return null;
      case "pv":
        // Zugfolge steht am Zeilenende und wird hier nicht ausgewertet.
        i = tokens.length;
        break;
      default:
        break;
    }
  }

  if (!info.depth || !info.scoreType) return null;
  return info;
}

export class StockfishEngine {
  #worker = null;
  #booted = false;
  #bootPromise = null;
  #busy = false;
  #search = null;
  #waiter = null;

  constructor(url = ENGINE_URL) {
    this.url = url;
  }

  /** Startet den Worker und wartet auf "readyok". Mehrfachaufruf ist harmlos. */
  init() {
    if (this.#booted) return Promise.resolve();
    if (!this.#bootPromise) {
      this.#bootPromise = this.#boot().catch((error) => {
        this.#bootPromise = null;
        throw error;
      });
    }
    return this.#bootPromise;
  }

  async #boot() {
    if (typeof Worker === "undefined") {
      throw new Error("Dieser Browser unterstützt keine Web Worker.");
    }

    let worker;
    try {
      worker = new Worker(this.url);
    } catch (error) {
      throw new Error(`Engine-Datei konnte nicht geladen werden (${this.url}): ${error.message}`);
    }
    this.#worker = worker;

    return new Promise((resolve, reject) => {
      let settled = false;

      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) {
          worker.terminate();
          if (this.#worker === worker) this.#worker = null;
          reject(error);
        } else {
          this.#booted = true;
          resolve();
        }
      };

      const timer = setTimeout(() => {
        finish(new Error("Die Engine hat nicht innerhalb von 30 Sekunden geantwortet."));
      }, 30000);

      worker.onerror = (event) => {
        if (typeof event.preventDefault === "function") event.preventDefault();
        const message = event && event.message ? event.message : "unbekannter Fehler";
        this.#failActive(new Error(`Engine-Fehler: ${message}`));
        finish(new Error(`Engine-Fehler: ${message}`));
      };

      worker.onmessage = (event) => {
        this.#receive(typeof event.data === "string" ? event.data : "");
      };

      this.#waitFor("uciok", 25000)
        .then(() => {
          worker.postMessage("isready");
          return this.#waitFor("readyok", 25000);
        })
        .then(() => finish(null))
        .catch((error) => finish(error));

      worker.postMessage("uci");
    });
  }

  /**
   * Sucht den besten Zug für eine Stellung.
   * @param {string} fen Stellung in FEN-Notation.
   * @param {number} depth Suchtiefe (1–30).
   * @param {{ onInfo?: (info: object) => void }} [options] Fortschritts-Callback.
   * @returns {Promise<string>} bester Zug in UCI-Notation (z. B. "e2e4", sonst "(none)").
   */
  async search(fen, depth, { onInfo } = {}) {
    await this.init();
    if (this.#busy) throw new EngineBusyError();

    const targetDepth = clampDepth(depth);
    const worker = this.#worker;
    if (!worker) throw new Error("Die Engine ist nicht gestartet.");

    this.#busy = true;

    return new Promise((resolve, reject) => {
      const search = {
        resolve,
        reject,
        onInfo,
        afterStop: null,
        stopRequested: false,
      };
      this.#search = search;

      try {
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${targetDepth}`);
      } catch (error) {
        this.#search = null;
        this.#busy = false;
        reject(error);
      }
    });
  }

  /**
   * Bricht die laufende Suche ab und wartet, bis die Engine wieder bereit ist.
   * Ohne laufende Suche passiert nichts.
   */
  async stop(timeoutMs = 6000) {
    const search = this.#search;
    if (!search) return;

    if (!search.stopRequested) {
      search.stopRequested = true;
      this.#worker?.postMessage("stop");
    }

    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        // Notausgang: Zustand freigeben, damit die Oberfläche nicht hängen bleibt.
        if (this.#search === search) {
          this.#search = null;
          this.#busy = false;
        }
        resolve();
      }, timeoutMs);

      search.afterStop = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }

  /** Beendet den Worker endgültig (z. B. beim Verlassen der Seite). */
  terminate() {
    this.#failActive(new Error("Die Engine wurde beendet."));
    this.#worker?.terminate();
    this.#worker = null;
    this.#booted = false;
    this.#bootPromise = null;
    this.#busy = false;
  }

  #failActive(error) {
    const search = this.#search;
    if (!search) return;
    this.#search = null;
    this.#busy = false;
    search.reject(error);
    search.afterStop?.();
  }

  #waitFor(token, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.#waiter?.token === token) {
          this.#waiter = null;
          reject(new Error(`Keine Antwort der Engine (${token}).`));
        }
      }, timeoutMs);

      this.#waiter = { token, timer, resolve };
    });
  }

  #receive(line) {
    if (!line) return;

    const waiter = this.#waiter;
    if (waiter && line === waiter.token) {
      this.#waiter = null;
      clearTimeout(waiter.timer);
      waiter.resolve();
      return;
    }

    const search = this.#search;
    if (!search) return;

    if (line.startsWith("info ")) {
      const info = parseInfoLine(line);
      if (info) search.onInfo?.(info);
      return;
    }

    if (line.startsWith("bestmove")) {
      const uci = line.split(/\s+/)[1] ?? "";
      this.#search = null;
      this.#busy = false;
      search.resolve(uci);
      search.afterStop?.();
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Stockfish-EXE über den lokalen Server                                      */
/* ------------------------------------------------------------------------- */

const API_ROOT = "/api";

/** Abstand zwischen zwei Statusabfragen während einer Suche. */
const POLL_INTERVAL_MS = 80;

/** Obergrenze für eine komplette Suche (die EXE hat serverseitig 120 s). */
const SEARCH_TIMEOUT_MS = 5 * 60 * 1000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (!response.ok) {
    const error = new Error(`Der lokale Server antwortet mit HTTP ${response.status}.`);
    // main.js wertet 404 als "keine lokale /api/-Schnittstelle" (statisch gehostet).
    error.status = response.status;
    throw error;
  }
  return response.json();
}

/**
 * Spricht mit der Stockfish-EXE, die server.ps1 als Kindprozess gestartet hat.
 * Die Schnittstelle ist identisch zu StockfishEngine, damit main.js beide
 * Engines austauschbar verwenden kann.
 */
export class ServerEngine {
  #name = "Stockfish (EXE)";
  #path = "";
  #busy = false;
  #lastInfoKey = "";

  /** Anzeigename der EXE laut UCI, z. B. "Stockfish 19". */
  get name() {
    return this.#name;
  }

  /** Vollständiger Pfad der EXE (für den Tooltip unter dem Brett). */
  get path() {
    return this.#path;
  }

  /** Fragt den Server, ob er die EXE starten konnte. */
  async init() {
    // Eine Suche aus einer früheren Sitzung (z. B. nach Neuladen) beenden.
    try {
      await requestJson(`${API_ROOT}/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // Ob der Server die API kennt, entscheidet die nächste Abfrage.
    }

    const info = await requestJson(`${API_ROOT}/engine`);
    if (!info || info.available !== true) {
      throw new Error(info?.error || "Die Stockfish-EXE ist auf diesem PC nicht verfügbar.");
    }

    if (info.name) this.#name = info.name;
    this.#path = info.path || "";

    // Etwas mehr als die 5-Sekunden-Kulanz des Servers, damit der Server einen
    // haengenden Prozess noch vor der ersten Abfrage neu starten kann.
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      const state = await requestJson(`${API_ROOT}/search`);
      if (!state || state.active !== true) break;
      await sleep(POLL_INTERVAL_MS);
    }

    return this;
  }

  /**
   * Sucht den besten Zug für eine Stellung.
   * @param {string} fen Stellung in FEN-Notation.
   * @param {number} depth Suchtiefe (1–30).
   * @param {{ onInfo?: (info: object) => void }} [options] Fortschritts-Callback.
   * @returns {Promise<string>} bester Zug in UCI-Notation (z. B. "e2e4", sonst "").
   */
  async search(fen, depth, { onInfo } = {}) {
    if (this.#busy) throw new EngineBusyError();
    this.#busy = true;
    this.#lastInfoKey = "";

    try {
      const started = await requestJson(`${API_ROOT}/search`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen, depth: clampDepth(depth) }),
      });

      if (!started || started.ok !== true) {
        if (started && started.busy) throw new EngineBusyError();
        throw new Error(started?.error || "Die EXE-Engine hat die Suche nicht gestartet.");
      }

      const id = started.id;
      const deadline = Date.now() + SEARCH_TIMEOUT_MS;

      while (true) {
        const state = await requestJson(`${API_ROOT}/search`);
        if (!state || state.id !== id) {
          // Eine andere Sitzung hat die Engine übernommen.
          return "";
        }

        if (state.info) this.#reportInfo(state.info, onInfo);
        if (state.error) throw new Error(state.error);
        if (state.active !== true) {
          return typeof state.bestmove === "string" ? state.bestmove : "";
        }

        if (Date.now() > deadline) {
          throw new Error("Die EXE-Engine hat nicht rechtzeitig geantwortet.");
        }

        await sleep(POLL_INTERVAL_MS);
      }
    } finally {
      this.#busy = false;
    }
  }

  /**
   * Bricht die laufende Suche ab und wartet, bis die Engine bereit ist.
   * Ohne laufende Suche passiert nichts.
   */
  async stop(timeoutMs = 6000) {
    if (!this.#busy) return;

    try {
      await requestJson(`${API_ROOT}/stop`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    } catch {
      // Der Warteblock unten gibt nach dem Timeout auf.
    }

    const deadline = Date.now() + timeoutMs;
    while (this.#busy && Date.now() < deadline) {
      await sleep(40);
    }
  }

  /** Beim Verlassen der Seite die Suche abbrechen (die EXE bleibt am Leben). */
  terminate() {
    try {
      fetch(`${API_ROOT}/stop`, {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }).catch(() => {});
    } catch {
      // Die Seite wird ohnehin verlassen.
    }
  }

  #reportInfo(info, onInfo) {
    if (!onInfo) return;
    const key = `${info.depth}:${info.nodes}:${info.scoreType}:${info.scoreValue}`;
    if (key === this.#lastInfoKey) return;
    this.#lastInfoKey = key;
    onInfo(info);
  }
}
