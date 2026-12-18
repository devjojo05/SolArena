# SolArena

> **English summary.** SolArena is an open-source website of PvP **skill mini-games** where players bet AVAX against each other: Snake Arena (real-time, up to 30 players), reaction duel, rock-paper-scissors, tic-tac-toe, connect four, paddle duel, typing race, mental math, memory, aim duel, Stroop colours, odd one out, dots and boxes and light cycles. There are **no casino games** (no coin flip game, dice, roulette, slots or cards): randomness only generates content that is identical for both players (and a verifiable coin toss decides who starts in turn-based games), and it can be checked afterwards. The games run on the website (a Node game server and a static React app). The **Avalanche C-Chain** only handles the money: a small immutable Solidity "vault" contract holds deposits in escrow, the game server records each win on-chain (the loser's balance pays the winner, 2% goes to a hardcoded treasury) and withdrawals are paid by the contract to the player's own wallet. The server can never send funds to itself, and players can always get their money back without it (`requestExit`, then `forceExit` after 60 s). Deploying the contract costs a few cents of gas and locks nothing. Run `npm start` (or double-click `lancer-local.bat`) for a local demo with fake AVAX and bots, or `npm run start:reel` / `lancer-reel.bat` for the real mode. Fuji testnet by default. Real-money skill games with stakes can still be regulated gambling depending on the country (France: ANJ), 18+ only; the operator is solely responsible for legal compliance. MIT licence.

SolArena est un site de **mini-jeux d'adresse** en joueur contre joueur où l'on mise des AVAX.

- **Pas de jeux de casino** : ni pile ou face, ni dés, ni roulette, ni machines à sous, ni cartes. Chaque partie se gagne par l'adresse, les réflexes ou la réflexion.
- **Les jeux tournent sur le site** : un serveur de jeu Node et une application web statique (React).
- **Avalanche ne gère que l'argent** : un petit smart contract Solidity, le « coffre » (`contracts/Arena.sol`), garde les dépôts sous séquestre. Il n'est pas modifiable et n'a pas de clé admin.
- Le serveur inscrit chaque victoire sur la chaîne. Il ne peut **jamais** envoyer d'argent vers lui-même ni vers une adresse de son choix.
- S'il disparaît, chaque joueur récupère son solde seul, en 60 s.
- Déployer le coffre coûte **quelques centimes** de frais réseau, et rien n'est bloqué.
- Réseau par défaut : **Fuji** (AVAX de test, sans valeur).
- La spécification de référence est [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

> **Avertissement légal.** Même pour des jeux d'adresse, miser de l'argent réel contre d'autres joueurs **peut être un jeu d'argent réglementé** selon le pays. **En France, c'est l'ANJ (Autorité nationale des jeux) qui encadre les jeux d'argent en ligne** : renseignez-vous avant toute ouverture au public. Les jeux avec mise sont **réservés aux 18 ans et plus**. Ce code est fourni à des fins éducatives et fonctionne sur le **réseau de test Fuji par défaut**. Celui qui déploie et exploite un site avec de l'argent réel est **seul responsable** du respect de la loi (licence, âge, vérification d'identité, lutte anti-blanchiment, fiscalité). Les auteurs ne donnent aucune garantie (voir [LICENSE](LICENSE)).

## Démarrage rapide

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent.

### Démo locale (faux AVAX)

Double-cliquez sur **`lancer-local.bat`**, ou tapez :

```bash
npm start
```

Cette commande fait tout :
- `npm install` si besoin ;
- démarre le serveur de jeu en mode démo, sans blockchain, et le site ;
- ajoute des **bots** : des serpents dans l'arène et des adversaires de duel, pour jouer seul ;
- ouvre http://localhost:5173.

Sur le site, cliquez sur **Jouer en démo** (aucun wallet nécessaire), puis sur **Recevoir 1 AVAX de démo** dans « Portefeuille », et jouez. `Ctrl+C`, ou fermer la fenêtre, arrête tout. `BOTS=0 npm start` désactive les bots.

### Mode réel (Avalanche)

Les 2 % vont à `0x30C33f0990F0E58f7e4845A4fEbdB75eF125C4d1`, écrite dans `contracts/Arena.sol` (constante `TREASURY`). Pour lancer votre propre copie du site avec une autre trésorerie, changez cette constante puis lancez `npm run build:contract` : tant qu'elle vaut `0x000…000`, le mode réel refuse de démarrer sur Fuji et sur Avalanche.

Double-cliquez ensuite sur **`lancer-reel.bat`**, ou tapez `npm run start:reel`.

1. Au premier lancement, `config-reel.env` est créé à partir de `config-reel.example.env` et s'ouvre dans le Bloc-notes : choisissez le réseau (`fuji` par défaut, ou `avalanche`) et mettez votre lien GitHub, puis relancez.
2. **GitHub** : si `GITHUB_URL` est rempli, le lanceur demande « Publier le code ? (o/N) ». Si oui, il vérifie qu'aucun fichier secret n'est inclus (`keys/`, `server/keys/`, `.env`, `config-reel.env`), fait le commit et le `git push`.
3. Le lanceur crée la clé du serveur (l'« arbitre », dans `server/keys/referee.key`) et affiche son adresse. Envoyez-lui un peu d'AVAX : environ 0,1 AVAX suffit pour commencer. Sur Fuji, le lien du robinet d'AVAX de test gratuits est affiché.
4. Il construit le site et démarre le serveur de jeu. Au premier démarrage, **le serveur déploie lui-même le coffre** dès que son wallet a des AVAX, puis l'enregistre dans `server/data/` pour les lancements suivants.

Sur Avalanche (vrais AVAX), il faut taper `MAINNET` pour confirmer. Pour ouvrir le site au public, `PUBLIC_URL` doit être une adresse `wss://` joignable depuis internet (proxy TLS, voir [`docs/DEPLOY.md`](docs/DEPLOY.md)).

Contenu de `config-reel.env` (jamais publié sur GitHub) :

| Variable | Rôle |
|---|---|
| `NETWORK` | `fuji` (AVAX de test, gratuits) ou `avalanche` (vrais AVAX) |
| `RPC_URL` | point d'accès RPC ; vide = RPC public d'Avalanche |
| `GITHUB_URL` | dépôt GitHub où publier le code ; vide = pas de publication |
| `PUBLIC_URL` | adresse publique du serveur de jeu, par exemple `wss://ton-domaine.com/ws` |
| `PORT` / `APP_PORT` | ports locaux du serveur de jeu (8787) et du site (4173) |
| `ARENA_ADDRESS` | coffre déjà déployé ; vide = le serveur le déploie tout seul au premier lancement |
| `VAULT_NAME` | nom du coffre |
| `MIN_DEPOSIT` | dépôt minimum en AVAX |

## Les 14 jeux

Tous les jeux sont arbitrés par le serveur : le navigateur affiche, il ne décide jamais d'un résultat.

| Jeu | Règle |
|---|---|
| **Snake Arena** | Temps réel, jusqu'à 30 joueurs. Si votre tête touche le corps d'un autre serpent, vous mourez et son propriétaire prend la valeur de votre serpent, moins 2 %. |
| **Duel de réflexes** | « Attends… » puis « GO ! » (écran vert) après 2 à 6 s. Dès la 2ᵉ manche, un piège bleu peut s'afficher un court instant avant le vert : cliquer dessus fait perdre la manche. Les deux cliquent au vert : le temps de réaction le plus court gagne la manche, et les deux temps s'affichent. Cliquer avant GO, ou en moins de 100 ms, fait perdre la manche. Le premier à 3 manches gagne. |
| **Pierre-Feuille-Ciseaux** | Le premier à 3 points gagne, 10 s par manche. Les choix restent cachés jusqu'à ce que les deux aient joué, puis ta carte s'affiche à côté de celle de l'adversaire. Égalité : manche rejouée. Ne pas choisir fait perdre la manche. |
| **Morpion** | Grille 3×3, le créateur joue les X. Un pile ou face vérifiable décide qui commence. 20 s par coup : dépasser le délai fait perdre. Grille pleine : égalité. |
| **Aligne 4** | 7 colonnes × 6 lignes, les pions tombent. Pile ou face pour savoir qui commence. 4 pions alignés gagnent. 30 s par coup : dépasser le délai fait perdre. Grille pleine : égalité. |
| **Raquettes** | Duel de raquettes en temps réel, le premier à 5 points gagne. Raquettes courtes et balle rapide, qui accélère encore à chaque renvoi. |
| **Frappe éclair** | La même phrase pour les deux (80 à 105 caractères, avec majuscules, chiffres et ponctuation) : le premier qui la tape exactement gagne. Les apostrophes et espaces des claviers de téléphone sont acceptés. Au bout de 90 s, le plus avancé gagne. |
| **Calcul mental** | 10 calculs de plus en plus durs, les mêmes pour les deux : additions et soustractions, puis divisions et calculs à trois nombres, puis priorités et parenthèses (par exemple 93 − 7 × 8). La première bonne réponse prend le point ; une erreur bloque 2 s ; 15 s par calcul. Le plus de points gagne. |
| **Mémoire** | 24 cartes, 12 paires, dont 4 paires « jumelles » : le même symbole dans une autre couleur. Chacun son tour (pile ou face pour commencer). Une paire rapporte 1 point et on rejoue. 15 s par carte. Le plus de paires gagne ; 6-6 : égalité. |
| **Viseur** | Chacun sa suite de cibles, la même pour les deux. Dès que tu cliques, touché ou raté, la cible suivante apparaît sans attente, un peu plus petite à chaque tir (son rayon passe de 7,5 % à 3,5 % du terrain en 25 tirs). Le premier à 20 cibles touchées gagne ; au bout de 60 s, le plus de cibles touchées gagne. |
| **Couleurs** | 15 questions : un nom de couleur écrit dans une autre encre. Il faut cliquer la couleur de l'encre… sauf quand la consigne passe à « MOT » : dès la 6ᵉ question, elle peut changer à chaque fois, et les boutons sont écrits dans des encres trompeuses. La première bonne réponse prend le point ; une erreur bloque 1,5 s. |
| **Intrus** | 10 grilles de symboles de plus en plus grandes (5×5 à 8×8), les mêmes pour les deux. Le premier qui clique le symbole différent prend le point. Dès la 4ᵉ grille les couleurs se mélangent (seule la forme compte), dès la 5ᵉ l'intrus peut être le même symbole à l'envers, et dès la 7ᵉ le même symbole en plus petit. Une erreur bloque 1 s ; 15 s par grille. |
| **Pipopipette** | 4×4 cases. Pile ou face pour commencer, puis chacun trace un trait à son tour. Fermer une case la gagne et fait rejouer. 25 s par coup : dépasser le délai fait perdre. Le plus de cases gagne ; 8-8 : égalité. |
| **Motos** | Temps réel sur une grille 48×32 : chaque moto laisse un mur derrière elle et accélère pendant la manche (de 12 à 20 cases par seconde). Toucher un mur, une traînée ou le bord fait perdre la manche ; si les deux s'écrasent ensemble, personne ne marque. Le premier à 3 manches gagne. |

Les règles complètes (délais, nombre maximum de manches, cas limites) sont dans la section 4 de [`docs/PROTOCOL.md`](docs/PROTOCOL.md).

### Duels

- 1 contre 1, même mise pour les deux. Le gagnant reçoit la mise du perdant, moins 2 %.
  Exemple : deux joueurs misent 0,1 AVAX. Le gagnant reçoit 0,098 AVAX du perdant, la trésorerie 0,002 AVAX.
- Égalité ou annulation : les mises sont débloquées, rien ne passe sur la chaîne et il n'y a aucun frais.
- Un joueur déconnecté a 30 s pour revenir, sinon il perd la partie.
- Un défi est public (visible dans le salon) ou privé (on ne peut le rejoindre que par le lien `#/duel/<id>`).
- Après une partie, chacun peut proposer une **revanche** avec la même mise.

### Snake Arena

- En entrant, vous engagez une mise prise sur votre solde : c'est la **valeur** de votre serpent.
- **Seule mort possible** : votre tête touche le corps d'un autre serpent. Les bords et votre propre corps ne tuent pas.
- Tête contre tête : le plus court meurt (à longueur égale, la plus grande valeur survit).
- **Kill** : vous prenez la valeur de la victime, moins 2 %. Exemple : votre serpent vaut 0,1 AVAX et vous tuez un serpent de 1 AVAX. Votre serpent vaut alors 0,1 + 0,98 = 1,08 AVAX, et 0,02 AVAX partent à la trésorerie.
- **Quitter** : compte à rebours de 3 s (on peut encore vous tuer), puis la valeur du serpent revient dans votre solde, sans frais ni transaction.
- **Déconnexion** : votre serpent va tout droit pendant 5 s, puis quitte l'arène de la même façon.
- La nourriture ne fait que grandir. Le boost coûte de la longueur et laisse de la nourriture derrière vous.

## Le circuit de l'argent

```
 dépôt  ──>  jeu sur le site  ──>  victoire inscrite sur Avalanche  ──>  retrait
 (1 tx)      (aucune tx)           (settle, signé par le serveur)        (cashOut ou forceExit)
```

1. **Dépôt** : votre wallet (Core, MetaMask, Rabby…) signe `deposit`. Les AVAX vont dans le coffre et sont crédités sur votre place.
2. **Jeu** : vous jouez autant que vous voulez, sans transaction à valider. Le serveur bloque vos mises sur votre solde disponible pendant la partie.
3. **Victoire** : le serveur envoie `settle`. Le contrat débite la place du perdant, crédite celle du gagnant (moins 2 %) et envoie les 2 % à la trésorerie, dans la même transaction.
4. **Retrait** : vous demandez un retrait sur le site, le serveur envoie `cashOut` et le contrat paie **directement votre wallet**, jamais une autre adresse.
5. **Sans le serveur** : `requestExit`, puis `forceExit` au moins 60 s plus tard. Le contrat vous rend tout votre solde, sans frais et sans le serveur.

### Frais

- **2 % de chaque gain** (`frais = floor(montant × 200 / 10 000)`, en nAVAX, 1 nAVAX = 10⁻⁹ AVAX) partent vers la trésorerie **`0x30C33f0990F0E58f7e4845A4fEbdB75eF125C4d1`**, écrite en dur dans `contracts/Arena.sol` (constante `TREASURY`).
- L'adresse et le taux ne peuvent pas changer : il n'y a ni fonction pour les modifier, ni clé admin, ni pause, ni proxy de mise à jour.
- **Aucun frais** sur les dépôts, les retraits, les sorties forcées, les égalités et les annulations.
- Le serveur ne touche aucune commission. Il paie lui-même les frais réseau de `settle` et `cashOut`.
- Côté joueur : seulement les frais réseau du dépôt (une fraction de centime). Rien n'est bloqué en caution.

## Contenu équitable et vérifiable

Aucun tirage au sort ne désigne le gagnant. Le hasard sert seulement à **générer le contenu de la partie** : délai avant le GO, phrase à taper, calculs, disposition des cartes, position des cibles, service de la balle. Ce contenu est **le même pour les deux joueurs**.

1. À la création d'un défi, le serveur tire `serverSeed` (32 octets aléatoires) et publie `serverSeedHash = sha256(serverSeed)`.
2. Chaque joueur envoie un `clientSeed` (texte de 64 caractères au plus).
3. `R = sha256(serverSeed || creatorSeed || opponentSeed)`, puis `stream(R, i) = sha256(R || u32le(i))`. Les générateurs de contenu sont dans le SDK (`packages/sdk/src/games`) et sont partagés par le serveur et le site.
4. Après la partie, le serveur révèle `serverSeed`. Le site recalcule le contenu et affiche « Vérifié ✓ » si tout correspond.

Pour vérifier vous-même (la première ligne doit être égale au `serverSeedHash` publié, la seconde est `R`) :

```bash
node -e "const c=require('crypto');const [s,a,b]=process.argv.slice(1);const k=Buffer.from(s,'hex');console.log(c.createHash('sha256').update(k).digest('hex'));console.log(c.createHash('sha256').update(Buffer.concat([k,Buffer.from(a),Buffer.from(b)])).digest('hex'))" <serverSeed en hex> <creatorSeed> <opponentSeed>
```

Ce mécanisme prouve que le serveur n'a pas changé le contenu après coup. Il ne prouve pas que le serveur n'a rien révélé à un complice : voir [`docs/TRUST_MODEL.md`](docs/TRUST_MODEL.md).

## Architecture

```
  Navigateur                                   Serveur de jeu (Node, ws)
 +---------------------------+   wss:// JSON  +--------------------------------+
 | Site statique             |<-------------->| Snake Arena + 13 jeux en duel  |
 | Vite + React 19 + viem    |  jeux, salon,  | soldes : chain / projected /   |
 | wallets EIP-6963          |  retraits      |          locked / available    |
 | (hébergeur statique, IPFS)|                | file settle/cashOut + journal  |
 +-------------+-------------+                +----------------+---------------+
               |                                               |
               | deposit, requestExit,                         | settle, cashOut
               | forceExit                                     | (clé de l'arbitre)
               | (signés par le joueur)                        |
               v                                               v
 +---------------------------------------------------------------------------+
 |  Smart contract « Arena » (Solidity 0.8, Avalanche C-Chain)                |
 |    un coffre par arbitre : détient les AVAX, une place par joueur          |
 |    (solde, total déposé, retiré, gagné, perdu, parties)                    |
 +-------------------+--------------------------------+----------------------+
                     | 2 % de chaque gain             | retraits
                     v                                v
   Trésorerie 0x30C3…C4d1 (constante)        wallet du joueur
```

- Le site se connecte au serveur de jeu en WebSocket. Le serveur lui indique le réseau, le coffre, l'adresse de l'arbitre et la trésorerie (message `hello`).
- Avant tout dépôt, le site vérifie que le code du coffre est exactement celui de ce dépôt (`keccak256` du code = `ARENA_RUNTIME_HASH`).
- Sur la chaîne, le site ne fait que deux choses : déposer, et sortir sans le serveur (`requestExit` / `forceExit`).
- Le serveur lit les places du coffre toutes les 3 s et envoie les `settle` / `cashOut` dans une file ordonnée. Chaque opération porte un numéro de séquence (nonce) : elle ne peut être appliquée qu'une fois, même si le serveur redémarre.

## Organisation du dépôt

```
lancer-local.bat         = npm start : démo locale (argent fictif, bots)
lancer-reel.bat          = npm run start:reel : GitHub, serveur (qui déploie le coffre), site
config-reel.example.env  modèle de configuration du mode réel (copié en config-reel.env)
contracts/Arena.sol      le smart contract (Solidity) : le coffre
contracts/test/          tests du contrat (Hardhat en mémoire, node --test)
contracts/verify/        entrée standard du compilateur, pour vérifier le code sur Snowtrace
scripts/                 start.mjs (lanceur), build-contract.mjs (compilation solc)
packages/sdk/            @solarena/sdk : constantes, ABI et bytecode du contrat (evm/),
                         protocole WebSocket (protocol.ts), générateurs de contenu (games/)
server/                  serveur de jeu (Node, ws, tsx) : tous les jeux + file on-chain
app/                     site web (Vite, React 19, viem), routeur par hash
docs/PROTOCOL.md         spécification (contrat, frais, jeux, WebSocket, lanceurs)
docs/test-vectors.json   vecteurs de test partagés
docs/DEPLOY.md           déploiement (Fuji, serveur, hébergement, Avalanche)
docs/TRUST_MODEL.md      ce que garantit la chaîne et ce qui demande de faire confiance
server/keys/             clé de l'arbitre : ignoré par git, ne jamais publier
server/data/             journal des transactions et adresse du coffre, ignoré par git
```

## Commandes manuelles

`npm start` et `npm run start:reel` marchent aussi sous Linux et macOS. Commandes utiles :

```bash
npm install            # à la racine : installe sdk, server et app
npm test               # tests du contrat, du SDK et du serveur
npm run typecheck      # TypeScript, 3 workspaces
npm run build:contract # recompile contracts/Arena.sol (après un changement de TREASURY)
```

### Démo locale sans blockchain

En mode `mock`, le serveur simule la chaîne : aucune transaction n'est envoyée et l'argent est fictif.

Terminal 1 :

```bash
CHAIN_MODE=mock npm run dev:server
```

Terminal 2 :

```bash
VITE_SERVER_URL=ws://localhost:8787 npm run dev:app
```

Sous PowerShell :

```powershell
$env:CHAIN_MODE="mock"; npm run dev:server
$env:VITE_SERVER_URL="ws://localhost:8787"; npm run dev:app
```

Ouvrez ensuite http://localhost:5173.

### Blockchain locale (vraies transactions, sans internet)

Mettez `NETWORK=local` dans `config-reel.env` : `npm run start:reel` démarre alors une blockchain Hardhat sur le port 8545, donne des AVAX de test à l'arbitre, et le serveur y déploie le coffre. Pour le test de bout en bout : `SMOKE_URL=ws://localhost:8787 npm run smoke -w @solarena/server`.

### Mode réel à la main

```bash
CHAIN_MODE=evm NETWORK=fuji VAULT_NAME=SolArena PUBLIC_URL=wss://jeux.example.com MIN_DEPOSIT=0.01 \
npm run start -w @solarena/server

VITE_SERVER_URL=wss://jeux.example.com VITE_NETWORK=fuji npm run build:app   # résultat : app/dist, un site statique
```

## Variables d'environnement

### Serveur (`server`)

| Variable | Défaut | Rôle |
|---|---|---|
| `CHAIN_MODE` | `evm` | `evm` (transactions réelles) ou `mock` (simulation locale, bouton faucet) |
| `NETWORK` | `fuji` | `fuji` (test), `avalanche` (vrais AVAX) ou `local` (Hardhat) |
| `RPC_URL` | RPC public | point d'accès RPC (par exemple un compte gratuit Infura, Ankr ou QuickNode) |
| `REFEREE_KEY` | `server/keys/referee.key` | clé de l'arbitre, seule à pouvoir envoyer `settle` et `cashOut` ; créée si absente |
| `ARENA_ADDRESS` | | coffre déjà déployé ; vide = celui enregistré dans `DATA_DIR`, sinon déploiement automatique |
| `VAULT_NAME` | `SolArena` | nom du coffre (32 octets au plus) |
| `PUBLIC_URL` | | adresse publique inscrite dans le coffre (128 octets au plus), en général `wss://…` |
| `MIN_DEPOSIT` | `0.01` | dépôt minimum **en AVAX**, au moins 0,001 |
| `PORT` | `8787` | port WebSocket |
| `DATA_DIR` | `server/data` | dossier du journal et de l'adresse du coffre |

En production, donnez des chemins absolus pour `REFEREE_KEY` et `DATA_DIR`.

### Site (`app`)

Ces variables sont lues au moment du build (`vite build`) et figées dans le site. Vous pouvez les mettre dans `app/.env.local`.

| Variable | Rôle |
|---|---|
| `VITE_SERVER_URL` | adresse WebSocket du serveur de jeu (`ws://localhost:8787` en local, `wss://…` en ligne) |
| `VITE_NETWORK` | réseau (`fuji` par défaut, ou `avalanche`) |
| `VITE_RPC_URL` | point d'accès RPC utilisé par le site (vide = RPC public) |
| `VITE_GITHUB_URL` | lien vers le code source affiché sur le site |

## Publier sur GitHub

`lancer-reel.bat` s'en charge si `GITHUB_URL` est rempli. Pour le faire à la main :

`keys/`, `server/keys/`, `server/data/`, `*.key`, `.env` et `config-reel.env` sont ignorés par git. Vérifiez avec `git status` qu'aucune clé ni aucun journal n'apparaît avant le premier commit.

```bash
git add .
git status
git commit -m "SolArena : première version"
git branch -M main
git remote add origin https://github.com/devjojo05/SolArena.git
git push -u origin main
```

## Documentation

- [`docs/PROTOCOL.md`](docs/PROTOCOL.md) : la spécification.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) : lancer le serveur, héberger le site, vérifier le contrat, passer sur Avalanche.
- [`docs/TRUST_MODEL.md`](docs/TRUST_MODEL.md) : à lire avant de miser.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) : contribuer.

## Licence

MIT, voir [LICENSE](LICENSE).
