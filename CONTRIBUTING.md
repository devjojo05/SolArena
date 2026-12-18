# Contribuer à SolArena

Merci de votre intérêt. Ce projet gère de l'argent : la correction du code passe avant tout le reste.

## La spécification d'abord

[`docs/PROTOCOL.md`](docs/PROTOCOL.md) est la source de vérité. Le smart contract, le SDK, le serveur et l'application doivent tous la suivre.

Une modification du protocole met à jour **dans la même pull request** :

1. `docs/PROTOCOL.md` ;
2. `docs/test-vectors.json`, si des valeurs partagées changent (hash, frais) ;
3. le contrat (`contracts/Arena.sol`), ses tests (`contracts/test`) et l'artefact régénéré (`npm run build:contract`) ;
4. le SDK (`packages/sdk`) et ses tests, y compris `protocol.ts` pour les messages WebSocket ;
5. le serveur et l'application ;
6. `README.md` et `docs/TRUST_MODEL.md` si le comportement visible ou les garanties changent.

Changer le contrat change son empreinte (`ARENA_RUNTIME_HASH`) : les coffres déjà déployés ne sont plus reconnus et il faut en déployer de nouveaux. Ouvrez d'abord une issue.

Ne seront pas acceptés :

- une clé admin, une pause, un proxy de mise à jour, une fonction de configuration ;
- un moyen de changer les frais ou la trésorerie ;
- un moyen pour l'arbitre de recevoir les fonds des joueurs, ou de payer une autre adresse que le joueur lui-même ;
- la suppression de la sortie forcée sans serveur (`requestExit` puis `forceExit`) ;
- **un jeu de casino ou de pur hasard** : pile ou face, dés, roulette, machines à sous, cartes pour de l'argent. Chaque jeu doit se gagner par l'adresse, les réflexes ou la réflexion.

## Mise en place

```bash
npm install          # à la racine
npm test             # contrat (node --test + Hardhat), SDK et serveur (vitest)
npm run typecheck    # TypeScript, 3 workspaces
```

Pour développer un jeu sans blockchain, double-cliquez sur `lancer-local.bat` sous Windows, ou lancez :

```bash
CHAIN_MODE=mock npm run dev:server
VITE_SERVER_URL=ws://localhost:8787 npm run dev:app
```

Le bouton faucet donne 1 AVAX fictif. Pour tester avec de vraies transactions sans internet, mettez `NETWORK=local` dans `config-reel.env` et lancez `npm run start:reel` (blockchain Hardhat locale), puis `SMOKE_URL=ws://localhost:8787 npm run smoke -w @solarena/server`.

## Ajouter un jeu

1. Proposez-le d'abord dans une issue : règles complètes, délais, cas d'égalité, abandon.
2. Ajoutez-le à la section 4 de `docs/PROTOCOL.md`, avec un nouvel identifiant (`GameId`, utilisé dans `settle.game`) et son action dans `duel_action` (section 5).
3. Le contenu tiré au hasard (positions, questions, délais) est une fonction déterministe de `R`, placée dans `packages/sdk/src/games/`, **identique pour les deux joueurs**. Le hasard ne doit jamais désigner le gagnant.
4. Écrivez les règles côté serveur, l'écran côté site, et les tests (règles, délais, égalité, abandon, vérification du contenu).

Le smart contract n'a pas à changer : il ne fait que journaliser le numéro du jeu.

## Règles de code

- TypeScript strict. Les montants en nAVAX sont des `bigint` dans le code et des chaînes décimales dans les messages WebSocket, jamais des `number`.
- Chaque message WebSocket est défini une seule fois, dans `packages/sdk/src/protocol.ts`. Le serveur valide tout message client avec `parseClientMessage`.
- La logique des jeux est déterministe et testée : à partir de `R` (contenu équitable) et des actions des joueurs, le résultat doit toujours être le même.
- Le serveur reste la seule autorité : le client affiche, il ne décide jamais d'un résultat.
- En Solidity, les paiements se font après toutes les modifications d'état, sous `nonReentrant`, et chaque refus a son erreur nommée (partagée avec `ARENA_ERRORS` dans le SDK).
- Aucun commentaire dans le code ni dans les fichiers de configuration : le code doit se lire seul et la documentation va dans `docs/` ou le README. Seule exception : la ligne de licence `SPDX-License-Identifier` de `contracts/Arena.sol`, lue par le compilateur Solidity.
- Les textes affichés aux joueurs sont en français.
- Les fichiers `.bat` gardent des fins de ligne CRLF et commencent par `chcp 65001` (accents).
- Une pull request contient des tests pour tout changement de logique (règles de jeu, frais, ordre des kills, encodage, file de transactions).
- Toutes les commandes ci-dessus doivent passer avant l'ouverture de la pull request.

## Ne jamais committer

- `keys/`, `*.key` ou toute autre clé privée ;
- `server/keys/` (clé de l'arbitre) et `server/data/` (journal des transactions du serveur) ;
- les fichiers `.env` et `config-reel.env` (seuls `.env.example` et `config-reel.example.env` sont versionnés) ;
- `dist/`, `node_modules/`, `cache/`, `artifacts/`.

## Signaler une faille

Ne publiez **pas** de faille de sécurité dans une issue publique. Utilisez le signalement privé de GitHub : onglet *Security*, puis *Report a vulnerability*. Décrivez :

- le scénario ;
- les fonctions ou messages concernés ;
- si possible, un test qui reproduit le problème.

## Licence

En contribuant, vous acceptez que votre contribution soit publiée sous licence MIT (voir [LICENSE](LICENSE)).
