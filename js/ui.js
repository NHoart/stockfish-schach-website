/**
 * ui.js – Brettdarstellung und Bedienoberfläche.
 *
 * Nutzt Chessground (lichess-Brett) nur zur Darstellung und für Klick-/Drag-Interaktion.
 * Alle Regeln kommen aus game.js, alle Engine-Aufrufe aus main.js.
 */

import { Chessground } from "../vendor/chessground.min.js";

/** chess.js nutzt "w"/"b", Chessground "white"/"black". */
const CG_COLOR = { w: "white", b: "black" };

/** localStorage-Schlüssel für das gewählte Farbschema. */
const THEME_STORAGE_KEY = "schach.theme";

/**
 * Wert der Automatik-Option; sie folgt dem hellen bzw. dunklen System-Theme.
 * Die Abbildung steht auch im Pre-Paint-Skript in index.html.
 */
const THEME_SYSTEM = "system";
const SYSTEM_LIGHT_THEME = "tageslicht";
const SYSTEM_DARK_THEME = "mitternacht";
const DEFAULT_THEME = "mitternacht";

/**
 * Dauer des Gleitens einer Figur. Chessground animiert selbst per JavaScript;
 * die Matt-Animation in app.css nutzt denselben Wert als Verzögerung.
 */
const MOVE_ANIMATION_MS = 220;

/** Höchstens so weit neigt sich eine Figur beim Ziehen (in Grad). */
const DRAG_TILT_MAX_DEG = 18;

/** Ab dieser Zeigerbewegung gilt der Druck als Ziehen (Chessground startet bei 3 px). */
const DRAG_TILT_THRESHOLD_PX = 5;

function formatEval(info, sideToMove) {
  if (!info || !info.scoreType) return "";
  const sign = sideToMove === "w" ? 1 : -1;

  if (info.scoreType === "mate") {
    const moves = info.scoreValue * sign;
    if (moves === 0) return "Matt";
    return moves > 0 ? `Matt für Weiß in ${moves}` : `Matt für Schwarz in ${-moves}`;
  }

  const pawns = (info.scoreValue / 100) * sign;
  const text = Math.abs(pawns).toFixed(2).replace(".", ",");
  if (pawns > 0) return `+${text}`;
  if (pawns < 0) return `−${text}`;
  return "0,00";
}

function formatNodes(nodes) {
  if (!nodes) return "";
  if (nodes >= 1_000_000) return `${(nodes / 1_000_000).toFixed(2).replace(".", ",")} Mio. Knoten`;
  if (nodes >= 1_000) return `${Math.round(nodes / 1_000)} Tsd. Knoten`;
  return `${nodes} Knoten`;
}

function formatEngineInfo(info, configuredDepth, sideToMove) {
  if (!info) return "";
  const parts = [`Tiefe ${info.depth}/${configuredDepth}`];
  const evaluation = formatEval(info, sideToMove);
  if (evaluation) parts.push(evaluation);
  const nodes = formatNodes(info.nodes);
  if (nodes) parts.push(nodes);
  return parts.join(" · ");
}

export class GameView {
  #promotionResolve = null;
  #matedSquare = null;
  #matedOverlay = null;
  #dragTilt = null;
  #themePreference = null;
  /** Referenz halten, damit die System-Abfrage samt Listener nicht eingesammelt wird. */
  #systemThemeQuery = null;

  constructor(handlers) {
    this.handlers = handlers;
    this.ground = null;

    this.els = {
      board: document.getElementById("board"),
      statusHeadline: document.getElementById("status-headline"),
      statusDetail: document.getElementById("status-detail"),
      thinking: document.getElementById("thinking"),
      engineInfo: document.getElementById("engine-info"),
      engineNote: document.getElementById("engine-note"),
      moves: document.getElementById("moves"),
      movesEmpty: document.getElementById("moves-empty"),
      movesTable: document.getElementById("moves-table"),
      movesBody: document.getElementById("moves-body"),
      newGame: document.getElementById("new-game"),
      undo: document.getElementById("undo"),
      depth: document.getElementById("depth"),
      depthValue: document.getElementById("depth-value"),
      sideInputs: Array.from(document.querySelectorAll('input[name="engine-side"]')),
      themeInputs: Array.from(document.querySelectorAll('input[name="theme"]')),
      promotion: document.getElementById("promotion"),
      promotionCancel: document.getElementById("promotion-cancel"),
      promotionButtons: Array.from(document.querySelectorAll("[data-promotion]")),
    };

    this.#bindControls();
    this.#bindDragTilt();
    this.#initTheme();
  }

  /** Brett aufbauen; muss genau einmal aufgerufen werden. */
  mountBoard(state) {
    // Die CSS-Animationen (Matt, Feld-Aufleuchten) warten auf das Ende des Gleitens.
    this.els.board.style.setProperty("--move-animation", `${MOVE_ANIMATION_MS}ms`);

    this.ground = Chessground(this.els.board, {
      fen: state.fen,
      orientation: CG_COLOR[state.playerColor],
      turnColor: CG_COLOR[state.turn],
      coordinates: true,
      animation: { enabled: true, duration: MOVE_ANIMATION_MS },
      highlight: { lastMove: true, check: true },
      selectable: { enabled: true },
      draggable: { enabled: true, showGhost: true },
      movable: {
        free: false,
        color: CG_COLOR[state.playerColor],
        dests: state.dests,
        showDests: true,
        events: {
          after: (from, to) => this.handlers.onMove(from, to),
        },
      },
    });
    this.render(state);
  }

  /** Gesamte Oberfläche aus dem Spielzustand neu zeichnen. */
  render(state) {
    const boardLocked =
      state.thinking || state.pendingPromotion || state.status.over || state.turn !== state.playerColor;

    this.ground?.set({
      fen: state.fen,
      orientation: CG_COLOR[state.playerColor],
      turnColor: CG_COLOR[state.turn],
      check: state.checkSquare || false,
      lastMove: state.lastMove ? [state.lastMove.from, state.lastMove.to] : [],
      movable: {
        color: boardLocked ? undefined : CG_COLOR[state.playerColor],
        dests: boardLocked ? new Map() : state.dests,
        free: false,
      },
    });

    this.#renderMatedKing(state);
    this.#renderStatus(state);
    this.#renderMoves(state);
    this.#renderControls(state);
  }

  /** Nur die Engine-Zeile aktualisieren (wird während der Suche oft aufgerufen). */
  updateEngineInfo(info, configuredDepth, sideToMove) {
    this.els.engineInfo.textContent = formatEngineInfo(info, configuredDepth, sideToMove);
  }

  /** Figurenauswahl bei Umwandlung; liefert "q" | "r" | "b" | "n" | null. */
  askPromotion(color) {
    if (this.#promotionResolve) return Promise.resolve(null);

    this.els.promotion.hidden = false;
    this.els.promotion.classList.toggle("promotion--white", color === "w");
    this.els.promotion.classList.toggle("promotion--black", color === "b");
    this.ground?.set({ movable: { color: undefined, dests: new Map() } });
    this.els.promotionButtons[0]?.focus();

    return new Promise((resolve) => {
      this.#promotionResolve = resolve;
    });
  }

  /** Offenen Umwandlungsdialog schließen (liefert null, als hätte man abgebrochen). */
  cancelPromotion() {
    this.#finishPromotion(null);
  }

  #finishPromotion(piece) {
    if (!this.#promotionResolve) return;
    const resolve = this.#promotionResolve;
    this.#promotionResolve = null;
    this.els.promotion.hidden = true;
    resolve(piece);
  }

  /**
   * Beim Ziehen neigt sich die Figur in die Richtung, in die der Zeiger wandert.
   *
   * Chessground verschiebt die gezogene Figur laufend per transform; eine Drehung
   * direkt am piece würde deshalb um den unverschobenen lokalen Ursprung kreisen.
   * Stattdessen übernimmt das ::before in app.css das Bild und dreht sich an Ort
   * und Stelle. Hier wird nur der Winkel --drag-tilt gesetzt, die CSS-Transition
   * glättet ihn. Nur echte Züge mit der eigenen Figur bekommen die Klasse
   * „dragging“ – Klicks und gesperrte Stellungen bleiben unberührt.
   */
  #bindDragTilt() {
    this.els.board.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || event.isPrimary === false) return;
      // Ein neuer Druck übernimmt auch dann, wenn ein alter Zustand hängen blieb.
      if (this.#dragTilt) this.#stopDragTilt(this.#dragTilt);
      this.#startDragTilt(event);
    });
  }

  #startDragTilt(event) {
    const drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      piece: null,
    };
    this.#dragTilt = drag;

    drag.onMove = (moveEvent) => this.#moveDragTilt(drag, moveEvent);
    drag.onEnd = (endEvent) => {
      if (endEvent.pointerId === drag.pointerId) this.#stopDragTilt(drag);
    };
    // Fensterwechsel oder abgebrochener Zeiger: Figur wieder aufrichten.
    drag.onBlur = () => this.#stopDragTilt(drag);

    window.addEventListener("pointermove", drag.onMove);
    window.addEventListener("pointerup", drag.onEnd);
    window.addEventListener("pointercancel", drag.onEnd);
    window.addEventListener("blur", drag.onBlur);
  }

  #moveDragTilt(drag, event) {
    if (this.#dragTilt !== drag || event.pointerId !== drag.pointerId) return;

    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;

    if (!drag.piece) {
      if (Math.hypot(dx, dy) < DRAG_TILT_THRESHOLD_PX) return;
      drag.piece = this.els.board.querySelector("piece.dragging");
      if (!drag.piece) return;
    }

    if (!drag.piece.isConnected) {
      this.#stopDragTilt(drag);
      return;
    }

    // Eine halbe Feldbreite zur Seite entspricht der vollen Neigung.
    const halfField = this.els.board.clientWidth / 16 || 1;
    const strength = Math.max(-1, Math.min(1, dx / halfField));
    drag.piece.style.setProperty(
      "--drag-tilt",
      `${(strength * DRAG_TILT_MAX_DEG).toFixed(2)}deg`,
    );
  }

  #stopDragTilt(drag) {
    if (this.#dragTilt !== drag) return;
    this.#dragTilt = null;
    drag.piece?.style.removeProperty("--drag-tilt");

    window.removeEventListener("pointermove", drag.onMove);
    window.removeEventListener("pointerup", drag.onEnd);
    window.removeEventListener("pointercancel", drag.onEnd);
    window.removeEventListener("blur", drag.onBlur);
  }

  /**
   * Matt: Der mattgesetzte König kippt zur Seite.
   *
   * Chessground positioniert die echten Figuren laufend per transform; eine
   * zusätzliche Drehung an derselben Figur würde die Brettposition verschieben.
   * Deshalb läuft die Drehung auf einer Kopie über dem Feld, während die echte
   * Figur ausgeblendet wird.
   */
  #renderMatedKing(state) {
    const square = state.matedKing || null;
    this.#matedSquare = square;

    if (!square) {
      this.#clearMatedKing();
      return;
    }

    if (this.#matedOverlay) {
      // Ein erneutes Zeichnen kann die Figur ersetzt haben.
      this.#pieceAt(square)?.classList.add("is-mated");
      return;
    }

    const place = (triesLeft) => {
      if (this.#matedSquare !== square || this.#matedOverlay) return;

      const king = this.#pieceAt(square);
      if (!king) {
        // Chessground zeichnet erst im nächsten Frame.
        if (triesLeft > 0) requestAnimationFrame(() => place(triesLeft - 1));
        return;
      }

      king.classList.add("is-mated");
      this.#matedOverlay = this.#createMatedKing(square, king, state.playerColor);
    };

    place(30);
  }

  /** Figur auf einem Feld – Chessground merkt sich den Feldschlüssel am Element. */
  #pieceAt(square) {
    for (const piece of this.els.board.querySelectorAll("piece")) {
      if (piece.cgKey === square) return piece;
    }
    return null;
  }

  /** Königskopie über dem Feld, die nach rechts (am Rand nach innen) umkippt. */
  #createMatedKing(square, king, playerColor) {
    const file = square.charCodeAt(0) - 97;
    const rank = Number(square.slice(1)) - 1;
    const flipped = playerColor === "b";
    const column = flipped ? 7 - file : file;
    const row = flipped ? rank : 7 - rank;

    const overlay = document.createElement("div");
    overlay.className = "mated-king";
    overlay.setAttribute("aria-hidden", "true");
    overlay.style.left = `${column * 12.5}%`;
    overlay.style.top = `${row * 12.5}%`;
    overlay.style.backgroundImage = getComputedStyle(king).backgroundImage;

    // Ganz rechts ist kein Platz mehr: Der König fällt nach innen, statt vom Brett zu kippen.
    if (column === 7) overlay.classList.add("mated-king--left");

    // In Chessgrounds eigenem Raster ablegen: cg-container ist auf ein Vielfaches
    // von 8 px gerundet und damit exakt das Feldraster der Figuren.
    const layer = this.els.board.querySelector("cg-container") ?? this.els.board;
    layer.append(overlay);
    return overlay;
  }

  /** Matt-Anzeige samt Königskopie entfernen (Neue Partie, Zug zurücknehmen). */
  #clearMatedKing() {
    this.#matedOverlay?.remove();
    this.#matedOverlay = null;

    for (const piece of this.els.board.querySelectorAll("piece.is-mated")) {
      piece.classList.remove("is-mated");
    }
  }

  #bindControls() {
    this.els.newGame.addEventListener("click", () => this.handlers.onNewGame());
    this.els.undo.addEventListener("click", () => this.handlers.onUndo());

    for (const input of this.els.sideInputs) {
      input.addEventListener("change", () => {
        if (input.checked) this.handlers.onSideChange(input.value);
      });
    }

    this.els.depth.addEventListener("input", () => {
      this.els.depthValue.textContent = this.els.depth.value;
      this.handlers.onDepthChange(Number(this.els.depth.value));
    });

    for (const button of this.els.promotionButtons) {
      button.addEventListener("click", () => this.#finishPromotion(button.dataset.promotion));
    }
    this.els.promotionCancel.addEventListener("click", () => this.#finishPromotion(null));

    this.els.promotion.addEventListener("click", (event) => {
      if (event.target === this.els.promotion) this.#finishPromotion(null);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.#promotionResolve) {
        this.#finishPromotion(null);
      }
    });
  }

  /** Gespeichertes Farbschema übernehmen und die Auswahl im Panel bedienbar machen. */
  #initTheme() {
    if (this.els.themeInputs.length === 0) return;

    let stored = null;
    try {
      stored = localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      // Ohne localStorage startet die Seite im Standard-Farbschema.
    }

    const storedInput = this.els.themeInputs.find((input) => input.value === stored);
    if (stored && !storedInput) {
      try {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } catch {
        // Kein Zugriff auf den Speicher: Der ungültige Wert bleibt einfach ungenutzt.
      }
    }

    this.#systemThemeQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;

    const defaultInput =
      this.els.themeInputs.find((input) => input.value === DEFAULT_THEME) ?? this.els.themeInputs[0];
    const active = storedInput ?? defaultInput;
    this.#applyThemePreference(active.value, { persist: false });

    for (const input of this.els.themeInputs) {
      input.addEventListener("change", () => {
        if (input.checked) this.#applyThemePreference(input.value);
      });
    }

    // Die Automatik reagiert live auf einen Wechsel des System-Farbschemas.
    const systemQuery = this.#systemThemeQuery;
    if (systemQuery) {
      const syncWithSystem = () => {
        if (this.#themePreference !== THEME_SYSTEM) return;
        this.#applyThemePreference(THEME_SYSTEM, { persist: false });
      };

      if (typeof systemQuery.addEventListener === "function") {
        systemQuery.addEventListener("change", syncWithSystem);
      } else if (typeof systemQuery.addListener === "function") {
        // Ältere Safari-Versionen kennen kein addEventListener auf MediaQueryList.
        systemQuery.addListener(syncWithSystem);
      }
    }
  }

  /** Konkretes Theme für die Automatik (hell/dunkel). */
  #systemTheme() {
    const prefersDark =
      this.#systemThemeQuery?.matches ??
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches);
    return prefersDark ? SYSTEM_DARK_THEME : SYSTEM_LIGHT_THEME;
  }

  /** Farbschema-Präferenz setzen und – außer beim Start – auf diesem Gerät merken. */
  #applyThemePreference(preference, { persist = true } = {}) {
    this.#themePreference = preference;
    const theme = preference === THEME_SYSTEM ? this.#systemTheme() : preference;
    document.documentElement.dataset.theme = theme;

    for (const input of this.els.themeInputs) {
      input.checked = input.value === preference;
    }

    if (!persist) return;

    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch {
      // Blockierte Speicherung: Das Farbschema gilt trotzdem für diese Sitzung.
    }
  }

  #renderStatus(state) {
    const { status } = state;
    this.els.statusHeadline.textContent = status.headline;
    this.els.statusHeadline.className = `status__headline status__headline--${status.kind}`;
    this.els.statusDetail.textContent = status.detail;
    this.els.thinking.hidden = !state.thinking;

    if (state.error) {
      this.els.engineNote.textContent = `Engine-Problem: ${state.error}`;
      this.els.engineNote.classList.add("engine-note--error");
    } else if (!state.ready) {
      this.els.engineNote.textContent = "Engine wird geladen …";
      this.els.engineNote.classList.remove("engine-note--error");
    } else if (state.engineSource === "exe") {
      const name = state.engineName || "Stockfish";
      this.els.engineNote.textContent = `${name} (deine EXE) ist bereit – alle Züge werden lokal berechnet.`;
      this.els.engineNote.classList.remove("engine-note--error");
    } else if (state.engineNotice) {
      this.els.engineNote.textContent = state.engineNotice;
      this.els.engineNote.classList.remove("engine-note--error");
    } else {
      const name = state.engineName || "Stockfish";
      this.els.engineNote.textContent = `${name} ist bereit – alle Züge werden lokal berechnet.`;
      this.els.engineNote.classList.remove("engine-note--error");
    }

    this.els.engineNote.title = state.enginePath || "";

    this.updateEngineInfo(state.engineInfo, state.depth, state.engineColor);
  }

  #renderMoves(state) {
    const rows = state.movePairs;
    const lastPlyIndex = state.moveCount - 1;

    this.els.movesEmpty.hidden = rows.length > 0;
    this.els.movesTable.hidden = rows.length === 0;
    this.els.movesBody.replaceChildren();

    rows.forEach((row, rowIndex) => {
      const tr = document.createElement("tr");
      const number = document.createElement("td");
      number.className = "moves__num";
      number.textContent = `${row.number}.`;
      tr.append(
        number,
        this.#plyCell(row.white?.san, rowIndex * 2, lastPlyIndex),
        this.#plyCell(row.black?.san, rowIndex * 2 + 1, lastPlyIndex),
      );
      this.els.movesBody.append(tr);
    });

    if (rows.length > 0) {
      this.els.moves.scrollTop = this.els.moves.scrollHeight;
    }
  }

  #plyCell(san, plyIndex, lastPlyIndex) {
    const td = document.createElement("td");
    if (!san) return td;

    if (plyIndex !== lastPlyIndex) {
      td.textContent = san;
      return td;
    }

    const highlight = document.createElement("span");
    highlight.className = "moves__last";
    highlight.textContent = san;
    td.append(highlight);
    return td;
  }

  #renderControls(state) {
    if (this.els.depthValue.textContent !== String(state.depth)) {
      this.els.depthValue.textContent = String(state.depth);
    }
    if (this.els.depth.value !== String(state.depth)) {
      this.els.depth.value = String(state.depth);
    }

    for (const input of this.els.sideInputs) {
      const shouldBeChecked = input.value === state.engineColor;
      if (input.checked !== shouldBeChecked) input.checked = shouldBeChecked;
    }

    this.els.undo.disabled = !state.canUndo;
  }
}
