/**
 * game.js – Schachregeln und Partiezustand.
 *
 * Kapselt chess.js (Rochade, en passant, Umwandlung, Schach, Matt, Remis)
 * und liefert fertige Daten für die Oberfläche. Enthält kein DOM und keine
 * Engine-Kommunikation.
 */

import { Chess } from "../vendor/chess.js";

export const WHITE = "w";
export const BLACK = "b";

/** "w" -> "Weiß", "b" -> "Schwarz" */
function colorName(color) {
  return color === WHITE ? "Weiß" : "Schwarz";
}

/** Gegenseite einer Farbe. */
export function opponent(color) {
  return color === WHITE ? BLACK : WHITE;
}

export class ChessGame {
  #chess = new Chess();

  /** Neue Partie aus der Grundstellung. */
  reset() {
    this.#chess.reset();
  }

  get fen() {
    return this.#chess.fen();
  }

  /** Farbe, die am Zug ist ("w" oder "b"). */
  get turn() {
    return this.#chess.turn();
  }

  /** Anzahl bereits gespielter Halbzüge. */
  get moveCount() {
    return this.#chess.history().length;
  }

  /** Letzter Zug als { from, to } oder null. */
  get lastMove() {
    const history = this.#chess.history({ verbose: true });
    if (history.length === 0) return null;
    const last = history[history.length - 1];
    return { from: last.from, to: last.to };
  }

  /** Alle legalen Züge von einem Feld (chess.js-Move-Objekte). */
  movesFrom(square) {
    return this.#chess.moves({ square, verbose: true });
  }

  /**
   * Führt einen Zug aus. Ungültige Züge führen zu null statt zu einer Exception.
   * @param {{ from: string, to: string, promotion?: string }} move
   */
  play({ from, to, promotion }) {
    try {
      return this.#chess.move(promotion ? { from, to, promotion } : { from, to });
    } catch {
      return null;
    }
  }

  /** Nimmt den letzten Halbzug zurück. */
  undo() {
    return this.#chess.undo();
  }

  /** Vollständige Zugliste (mit SAN, Figuren, Feldern). */
  historyVerbose() {
    return this.#chess.history({ verbose: true });
  }

  /** true, wenn die Farbe mindestens einen Zug gemacht hat. */
  hasPlayerMove(color) {
    return this.#chess.history({ verbose: true }).some((move) => move.color === color);
  }

  /**
   * Zielfelder für die Brett-Darstellung: Map von Ausgangsfeld auf Zielfelder.
   * Leer, wenn die Farbe nicht am Zug ist.
   */
  destsFor(color) {
    const dests = new Map();
    if (this.#chess.turn() !== color) return dests;

    for (const move of this.#chess.moves({ verbose: true })) {
      const targets = dests.get(move.from);
      if (targets) {
        if (!targets.includes(move.to)) targets.push(move.to);
      } else {
        dests.set(move.from, [move.to]);
      }
    }
    return dests;
  }

  /** Feld des Königs einer Farbe – oder null, wenn er nicht auf dem Brett steht. */
  kingSquare(color) {
    for (const row of this.#chess.board()) {
      for (const square of row) {
        if (square && square.type === "k" && square.color === color) return square.square;
      }
    }
    return null;
  }

  /** Feld des mattgesetzten Königs – sonst null. */
  matedKingSquare() {
    if (!this.#chess.isCheckmate()) return null;
    return this.kingSquare(this.#chess.turn());
  }

  /** Feld des Königs, der im Schach steht – sonst null. */
  checkSquare() {
    if (!this.#chess.inCheck()) return null;
    return this.kingSquare(this.#chess.turn());
  }

  /**
   * Spielstatus in Textform.
   * @returns {{ over: boolean, kind: "mate"|"draw"|"check"|"play", headline: string, detail: string }}
   */
  status() {
    const chess = this.#chess;
    const turn = chess.turn();
    const turnName = colorName(turn);

    if (chess.isCheckmate()) {
      const winner = colorName(opponent(turn));
      return {
        over: true,
        kind: "mate",
        headline: `Matt – ${winner} gewinnt`,
        detail: `${turnName} ist mattgesetzt und kann keinen Zug mehr ausführen.`,
      };
    }

    if (chess.isStalemate()) {
      return {
        over: true,
        kind: "draw",
        headline: "Remis – Patt",
        detail: `${turnName} hat keine legalen Züge, steht aber nicht im Schach.`,
      };
    }

    if (chess.isInsufficientMaterial()) {
      return {
        over: true,
        kind: "draw",
        headline: "Remis – unzureichendes Material",
        detail: "Es ist zu wenig Material auf dem Brett, um noch matt zu setzen.",
      };
    }

    if (chess.isThreefoldRepetition()) {
      return {
        over: true,
        kind: "draw",
        headline: "Remis – dreifache Stellungswiederholung",
        detail: "Dieselbe Stellung ist zum dritten Mal entstanden.",
      };
    }

    if (chess.isDrawByFiftyMoves()) {
      return {
        over: true,
        kind: "draw",
        headline: "Remis – 50-Züge-Regel",
        detail: "Seit 50 Zügen wurde weder geschlagen noch ein Bauer gezogen.",
      };
    }

    if (chess.isDraw()) {
      return {
        over: true,
        kind: "draw",
        headline: "Remis",
        detail: "Die Partie endet unentschieden.",
      };
    }

    if (chess.inCheck()) {
      return {
        over: false,
        kind: "check",
        headline: `Schach – ${turnName} ist am Zug`,
        detail: "Der König ist angegriffen und muss den Schachangriff beantworten.",
      };
    }

    return {
      over: false,
      kind: "play",
      headline: `${turnName} ist am Zug`,
      detail: "",
    };
  }

  /** Zugliste als Zeilen: [{ number, white, black }] */
  movePairs() {
    const rows = [];
    const history = this.#chess.history({ verbose: true });

    history.forEach((move, index) => {
      if (index % 2 === 0) {
        rows.push({ number: Math.floor(index / 2) + 1, white: move, black: null });
      } else if (rows.length > 0) {
        rows[rows.length - 1].black = move;
      }
    });

    return rows;
  }
}
