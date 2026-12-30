# Serveur Escape Coop — v3.0

Ce dossier est **tout le site en ligne** du jeu :

- `serveur.js` : le petit programme (Node.js) qui relie les 2 joueurs avec un code de partie à 4 chiffres, et qui affiche le jeu.
- `package.json` : la « carte d'identité » du programme (Render s'en sert pour l'installer).
- `public/` : la version web du jeu, exportée depuis Godot (déjà prête, rien à faire).
  - `index.wasm.gz` : le moteur Godot (compressé). **Ne change jamais** tant que tu restes en Godot 4.7.2.
  - `index.pck` : TON jeu (scènes, scripts). C'est le seul fichier qui change quand tu modifies le jeu.

Adresses une fois en ligne (remplace par le nom de ton service) :
- le jeu : `https://escape-coop-xxx.onrender.com`
- test du serveur : `https://escape-coop-xxx.onrender.com/sante` → affiche « ok »

- `CREDITS_v3.0.md` : les ressources gratuites utilisées et leurs licences.

La mise en ligne pas à pas est dans la notice donnée à part (elle contient les solutions : ne la mets pas en ligne).
