// Escape Coop — serveur relais v1.3
// 1) Sert la version web du jeu (dossier "public") : https://ton-serveur.onrender.com
// 2) Relie les 2 joueurs par WebSocket (adresse /ws) avec un code de partie à 4 chiffres.
//    Le serveur ne comprend rien au jeu : il transmet simplement les messages de l'un à l'autre.

const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 8080;
const DOSSIER_JEU = path.join(__dirname, "public");
const MAX_PARTIES = 200;

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".pck": "application/octet-stream",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
};

// ---------------------------------------------------------------- Site web (le jeu)

function servirFichier(req, res) {
  let url = decodeURIComponent((req.url || "/").split("?")[0]);
  if (url === "/sante") {
    res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("ok - parties en cours : " + parties.size);
  }
  if (url === "/") url = "/index.html";
  const chemin = path.normalize(path.join(DOSSIER_JEU, url));
  if (!chemin.startsWith(DOSSIER_JEU)) {
    res.writeHead(403);
    return res.end();
  }
  const type = TYPES[path.extname(chemin).toLowerCase()] || "application/octet-stream";
  const entetes = {
    "Content-Type": type,
    "Cache-Control": url === "/index.html" ? "no-cache" : "public, max-age=300",
  };
  // Les gros fichiers (.wasm, .pck) sont rangés compressés (.gz) pour aller plus vite.
  const accepteGzip = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  if (fs.existsSync(chemin + ".gz") && (accepteGzip || !fs.existsSync(chemin))) {
    if (accepteGzip) {
      entetes["Content-Encoding"] = "gzip";
      entetes["Vary"] = "Accept-Encoding";
      res.writeHead(200, entetes);
      return fs.createReadStream(chemin + ".gz").pipe(res);
    }
    res.writeHead(200, entetes);
    return fs.createReadStream(chemin + ".gz").pipe(require("zlib").createGunzip()).pipe(res);
  }
  fs.stat(chemin, (err, infos) => {
    if (err || !infos.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(
        url === "/index.html"
          ? "Le serveur marche ! Mais le jeu n'est pas encore dans le dossier public/."
          : "Introuvable"
      );
    }
    entetes["Content-Length"] = infos.size;
    res.writeHead(200, entetes);
    fs.createReadStream(chemin).pipe(res);
  });
}

const serveurHttp = http.createServer(servirFichier);

// ---------------------------------------------------------------- Relais des parties

// code -> { hote: WebSocket, invite: WebSocket|null, idInvite: number }
const parties = new Map();

function nouveauCode() {
  for (let i = 0; i < 1000; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!parties.has(code)) return code;
  }
  return null;
}

function envoyer(ws, objet) {
  if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(objet));
}

const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });

serveurHttp.on("upgrade", (req, socket, head) => {
  if ((req.url || "").split("?")[0] !== "/ws") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws) => {
  ws.enVie = true;
  ws.code = null;
  ws.on("pong", () => (ws.enVie = true));

  ws.on("message", (data, estBinaire) => {
    // Paquet du jeu : on le renvoie tel quel à l'autre joueur.
    if (estBinaire) {
      const p = parties.get(ws.code);
      if (!p) return;
      const autre = ws === p.hote ? p.invite : p.hote;
      if (autre && autre.readyState === autre.OPEN) autre.send(data, { binary: true });
      return;
    }
    // Message de contrôle (texte JSON) : créer / rejoindre.
    let m;
    try {
      m = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (ws.code) return; // déjà dans une partie
    if (m.t === "creer") {
      if (parties.size >= MAX_PARTIES) return envoyer(ws, { t: "erreur", message: "Serveur plein, réessaie plus tard." });
      const code = nouveauCode();
      if (!code) return envoyer(ws, { t: "erreur", message: "Serveur plein, réessaie plus tard." });
      parties.set(code, { hote: ws, invite: null, idInvite: 0 });
      ws.code = code;
      envoyer(ws, { t: "cree", code });
      console.log(`Partie ${code} créée (${parties.size} en cours)`);
    } else if (m.t === "rejoindre") {
      const code = String(m.code || "");
      const p = parties.get(code);
      if (!p) return envoyer(ws, { t: "erreur", message: `Aucune partie avec le code ${code}. Vérifie le code affiché chez Sam.` });
      if (p.invite) return envoyer(ws, { t: "erreur", message: "Cette partie a déjà 2 joueurs." });
      const id = Number.isInteger(m.id) && m.id > 1 && m.id < 2147483648 ? m.id : 2;
      p.invite = ws;
      p.idInvite = id;
      ws.code = code;
      envoyer(ws, { t: "rejoint" });
      envoyer(p.hote, { t: "arrive", id });
      console.log(`Partie ${code} : Alex a rejoint`);
    }
  });

  ws.on("close", () => {
    const p = parties.get(ws.code);
    if (!p) return;
    if (ws === p.hote) {
      // Sam part : la partie est terminée.
      envoyer(p.invite, { t: "parti" });
      if (p.invite) p.invite.close(1000, "fin");
      parties.delete(ws.code);
      console.log(`Partie ${ws.code} fermée`);
    } else if (ws === p.invite) {
      // Alex part : Sam garde la partie, Alex peut revenir avec le même code.
      p.invite = null;
      envoyer(p.hote, { t: "parti", id: p.idInvite });
      console.log(`Partie ${ws.code} : Alex est parti`);
    }
  });
});

// Toutes les 25 s : vérifie que les joueurs sont toujours là (et garde la connexion active).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.enVie) {
      ws.terminate();
      continue;
    }
    ws.enVie = false;
    ws.ping();
  }
}, 25000);

serveurHttp.listen(PORT, () => console.log(`Serveur Escape Coop prêt sur le port ${PORT}`));
