/**
 * Freebuff-Sites-Worker für die Online-Fassung.
 *
 * Die Seite ist statisch; Engine und Schachregeln laufen im Browser. Der Worker
 * liefert deshalb nur die Dateien aus public/ aus. `/api/…` gehört zum lokalen
 * PowerShell-Server (server.ps1) und existiert online nicht – ein klarer
 * JSON-404 verhindert, dass eine HTML-Seite versehentlich als JSON gelesen wird.
 */
export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (pathname === "/api" || pathname.startsWith("/api/")) {
      return new Response(
        JSON.stringify({ error: "Diese Fassung läuft ohne lokalen Server." }),
        {
          status: 404,
          headers: { "content-type": "application/json; charset=utf-8" },
        },
      );
    }

    return env.ASSETS.fetch(request);
  },
};
