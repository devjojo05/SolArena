# Déploiement de SolArena

> Lisez l'avertissement légal du [README](../README.md) avant tout déploiement avec de l'argent réel.

Il faut trois choses :

1. **l'adresse de la trésorerie** (les 2 %) écrite dans le contrat ;
2. **le serveur de jeu**, qui déploie le coffre tout seul au premier démarrage ;
3. **le site web**, un dossier statique (`app/dist`).

Un seul VPS (Ubuntu, 1 à 2 Go de RAM) et un nom de domaine suffisent pour tout héberger : le serveur de jeu et le site tournent sur la même machine, derrière Caddy, qui gère le HTTPS.

## 0. La voie automatique : `lancer-reel.bat` (= `npm run start:reel`)

Le lanceur lit `config-reel.env`, créé au premier lancement. Ensuite :

1. Il refuse de démarrer sur Fuji ou Avalanche si la trésorerie vaut encore `0x000…000` (section 1).
2. Sur `avalanche` (vrais AVAX), il faut taper `MAINNET` pour confirmer.
3. Si `GITHUB_URL` est rempli, il propose de publier le code. Il vérifie qu'aucun fichier secret n'est inclus, fait le commit puis le `git push`.
4. Il crée la clé du serveur (l'arbitre) si besoin, affiche son adresse, son solde et, sur Fuji, le lien du robinet d'AVAX de test.
5. Il construit le site et démarre le serveur de jeu (`CHAIN_MODE=evm`) et le site (`vite preview`).

Au premier démarrage, le serveur attend que son wallet ait des AVAX, déploie le coffre, puis l'enregistre dans `server/data/arena-<réseau>-<arbitre>.json`. Les lancements suivants réutilisent ce coffre.

Lancer depuis un PC suffit pour essayer. Pour un site public qui tourne en continu, suivez les sections 3 à 5.

## 1. L'adresse de la trésorerie

Les 2 % de chaque gain vont à une adresse écrite en dur dans le contrat. Mettez la vôtre dans `contracts/Arena.sol` : une adresse `0x…` d'un wallet ordinaire (Core, MetaMask, Rabby…), pas celle d'un contrat qui refuserait les paiements.

```solidity
address public constant TREASURY = 0xVotreAdresse...;
```

Puis recompilez et relancez les tests :

```bash
npm run build:contract
npm test
```

`build:contract` régénère l'ABI, le bytecode et l'empreinte du code (`packages/sdk/src/evm/artifact.ts`) ainsi que `contracts/verify/Arena.standard-input.json`. Une fois un coffre déployé, sa trésorerie ne peut plus changer : une autre adresse demande un nouveau coffre.

## 2. Ce que coûte le déploiement

- Le coffre fait environ 8 Ko de code : son déploiement consomme environ 2 millions de gas, soit **quelques centimes** sur Avalanche. Rien n'est bloqué en caution.
- Chaque `settle` ou `cashOut` coûte une fraction de centime, payée par le wallet du serveur. Environ 0,1 AVAX suffit pour commencer ; surveillez ce solde.
- Les joueurs paient seulement les frais réseau de leur dépôt.

## 3. Le VPS

Exemple pour Ubuntu 24.04, avec l'utilisateur `ubuntu` et le domaine `ton-domaine.com`, dont l'enregistrement DNS « A » pointe vers l'IP du VPS.

```bash
sudo apt update && sudo apt install -y git curl caddy
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs
git clone https://github.com/devjojo05/SolArena.git ~/solarena
cd ~/solarena && npm ci
```

Ouvrez les ports 22, 80 et 443 dans le pare-feu, et **pas** le port 8787.

### Clé de l'arbitre

Le serveur crée sa clé (`server/keys/referee.key`, droits 600) au premier démarrage et affiche son adresse. Envoyez-lui un peu d'AVAX.

- Elle ne reçoit jamais de commission et ne peut pas jouer dans son propre coffre.
- Gardez-en une sauvegarde hors ligne. Si elle est perdue, plus personne ne peut envoyer `settle` ni `cashOut` pour ce coffre ; les joueurs récupèrent alors leur solde avec `requestExit` puis `forceExit`.
- Ne la mettez jamais sur GitHub (`server/keys/` est ignoré par git).

### Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `CHAIN_MODE` | `evm` | `evm` pour les transactions réelles, `mock` pour une simulation locale |
| `NETWORK` | `fuji` | `fuji` (test), `avalanche` (vrais AVAX) ou `local` (Hardhat) |
| `RPC_URL` | RPC public | point d'accès RPC ; en production, un compte gratuit chez un fournisseur (Infura, Ankr, QuickNode…) |
| `REFEREE_KEY` | `server/keys/referee.key` | clé de l'arbitre |
| `ARENA_ADDRESS` | | coffre déjà déployé ; vide = celui enregistré dans `DATA_DIR`, sinon déploiement automatique |
| `VAULT_NAME` | `SolArena` | nom du coffre (32 octets au plus) |
| `PUBLIC_URL` | | adresse publique du serveur, inscrite dans le coffre, par exemple `wss://ton-domaine.com/ws` |
| `MIN_DEPOSIT` | `0.01` | dépôt minimum **en AVAX**, au moins 0,001 |
| `PORT` | `8787` | port WebSocket local |
| `DATA_DIR` | `server/data` | journal des transactions et adresse du coffre |

`DATA_DIR` contient le journal des transactions en attente. Le serveur l'utilise au redémarrage pour renvoyer les opérations non appliquées, une seule fois chacune. Ne le supprimez pas et ne lancez **jamais deux serveurs sur le même coffre** : ils se disputeraient les numéros de séquence.

### Service systemd

`/etc/systemd/system/solarena.service` :

```ini
[Unit]
Description=SolArena game server
After=network-online.target
Wants=network-online.target

[Service]
User=ubuntu
WorkingDirectory=/home/ubuntu/solarena
Environment=CHAIN_MODE=evm
Environment=NETWORK=fuji
Environment=REFEREE_KEY=/home/ubuntu/solarena/server/keys/referee.key
Environment=VAULT_NAME=SolArena
Environment=PUBLIC_URL=wss://ton-domaine.com/ws
Environment=MIN_DEPOSIT=0.01
Environment=DATA_DIR=/home/ubuntu/solarena/server/data
Environment=PORT=8787
ExecStart=/usr/bin/npm run start -w @solarena/server
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now solarena
journalctl -u solarena -f
```

La dernière commande affiche le journal du serveur : l'adresse de l'arbitre, puis celle du coffre.

## 4. Le site web

Les variables `VITE_*` sont figées dans le build :

```bash
cd ~/solarena
VITE_SERVER_URL=wss://ton-domaine.com/ws \
VITE_NETWORK=fuji \
VITE_GITHUB_URL=https://github.com/devjojo05/SolArena \
npm run build:app
```

Le site compilé est dans `app/dist/`.

| Variable | Rôle |
|---|---|
| `VITE_SERVER_URL` | adresse `wss://` du serveur de jeu |
| `VITE_NETWORK` | `fuji` ou `avalanche` |
| `VITE_RPC_URL` | RPC utilisé par le site (vide = RPC public) |
| `VITE_GITHUB_URL` | lien vers le code source |

Les adresses du coffre, de l'arbitre et de la trésorerie ne sont pas à configurer : le serveur les envoie au site dans son message `hello`, et le site vérifie l'empreinte du code du coffre avant chaque dépôt.

`app/dist` est un site statique : il fonctionne aussi sur GitHub Pages, Cloudflare Pages, Netlify ou IPFS (routeur par hash, chemins relatifs).

## 5. HTTPS avec Caddy (site et WebSocket sur le même domaine)

`/etc/caddy/Caddyfile` :

```
ton-domaine.com {
    handle /ws* {
        reverse_proxy 127.0.0.1:8787
    }
    handle /health {
        reverse_proxy 127.0.0.1:8787
    }
    handle {
        root * /home/ubuntu/solarena/app/dist
        file_server
    }
}
```

```bash
sudo chmod o+x /home/ubuntu
sudo systemctl reload caddy
```

Caddy obtient le certificat HTTPS tout seul. Le site est alors sur `https://ton-domaine.com` et le serveur de jeu sur `wss://ton-domaine.com/ws`.

Choisissez un VPS proche de vos joueurs (en Europe pour des joueurs français) : dans les jeux en temps réel (Snake Arena, Raquettes, Motos), la latence compte.

### Mettre à jour

```bash
cd ~/solarena && git pull && npm ci
VITE_SERVER_URL=wss://ton-domaine.com/ws VITE_NETWORK=fuji npm run build:app
sudo systemctl restart solarena
```

## 6. Vérifier le contrat sur Snowtrace

Pour que tout le monde puisse lire le code du coffre déployé :

1. Ouvrez l'adresse du coffre sur Snowtrace (testnet.snowtrace.io pour Fuji, snowtrace.io pour Avalanche), onglet « Contract », puis « Verify and Publish ».
2. Choisissez « Solidity (Standard-Json-Input) », le compilateur `v0.8.39` et la licence MIT.
3. Envoyez `contracts/verify/Arena.standard-input.json`, créé par `npm run build:contract` (il n'est pas versionné).
4. Arguments du constructeur : le dépôt minimum (en nAVAX), le nom et l'URL, encodés en ABI. Ils figurent à la fin des données de la transaction de déploiement ; Snowtrace les retrouve en général tout seul.

Le code déployé est identique pour tous les coffres : son empreinte (`ARENA_RUNTIME_HASH`) est affichée sur la page « Comment ça marche » du site.

## 7. Passer sur Avalanche (vrais AVAX)

Ne passez sur Avalanche qu'après avoir vérifié le cadre légal du pays où vous opérez (en France : ANJ). Même des jeux d'adresse avec mise peuvent y être des jeux d'argent réglementés.

Mettez `NETWORK=avalanche` (dans `config-reel.env`, ou dans le service systemd et le build du site). Le coffre de Fuji ne sert pas sur Avalanche : le serveur en déploie un nouveau.

### Liste de vérification

- **Audit** du contrat par une équipe indépendante. Il garde l'argent des joueurs.
- **Contrat vérifié** sur Snowtrace (section 6).
- **Fournisseur RPC dédié** pour le serveur. Le RPC public limite le débit.
- **Surveillance de la clé de l'arbitre.** Elle ne peut pas voler les fonds vers elle-même : le contrat ne paie que la trésorerie et les joueurs. Mais une clé volée peut **inventer des résultats** : déclarer qu'un wallet complice a battu tout le monde et vider ainsi toutes les places vers lui. Donc :
  - clé uniquement sur le serveur, fichier en `chmod 600`, machine à jour, accès SSH par clé ;
  - alertes sur le solde de l'arbitre, sur les erreurs de la file de transactions et sur les gains anormaux (événements `Settled`, publics) ;
  - en cas de doute : arrêtez le serveur, fermez le coffre aux dépôts (`update(false, url)` signé par l'arbitre) et prévenez les joueurs, qui retirent leur solde par le site ou par `requestExit` puis `forceExit`. Une clé d'arbitre ne se révoque pas : relancez le serveur avec une nouvelle clé, donc un nouveau coffre.
- **Anti-triche** : limitez les mises tant que vous n'avez pas de détection de bots (les jeux de réflexes et de frappe y sont sensibles, voir [TRUST_MODEL.md](TRUST_MODEL.md)).
- **Sauvegardes** : clé de l'arbitre et `DATA_DIR`.

### Pas de mise à jour du contrat

Le coffre n'a ni proxy, ni clé admin, ni fonction pour changer les frais ou la trésorerie : personne ne peut changer les règles une fois déployé. En contrepartie, un bug ne se corrige pas sur place : il faut déployer un nouveau coffre et demander aux joueurs de retirer leurs fonds de l'ancien.
