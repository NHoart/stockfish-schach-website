/**
 * ui.js – Brettdarstellung und Bedienoberfläche.
 *
 * Nutzt Chessground (lichess-Brett) nur zur Darstellung und für Klick-/Drag-Interaktion.
 * Alle Regeln kommen aus game.js, alle Engine-Aufrufe aus main.js.
 */

import { Chessground } from "../vendor/chessground.min.js";

/** chess.js nutzt "w"/"b", Chessground "white"/"black". */
const CG_COLOR = { w: "white", b: "black" };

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
      promotion: document.getElementById("promotion"),
      promotionCancel: document.getElementById("promotion-cancel"),
      promotionButtons: Array.from(document.querySelectorAll("[data-promotion]")),
    };

    this.#bindControls();
  }

  /** Brett aufbauen; muss genau einmal aufgerufen werden. */
  mountBoard(state) {
    this.ground = Chessground(this.els.board, {
      fen: state.fen,
      orientation: CG_COLOR[state.playerColor],
      turnColor: CG_COLOR[state.turn],
      coordinates: true,
      animation: { enabled: true, duration: 160 },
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
