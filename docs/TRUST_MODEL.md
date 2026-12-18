# Modèle de confiance

Ce document décrit honnêtement à qui un joueur fait confiance quand il mise sur SolArena.

En résumé :

- **la garde de l'argent est garantie par la chaîne** : personne, pas même le serveur, ne peut envoyer vos fonds ailleurs que vers votre wallet ou, pour les 2 % de frais, vers la trésorerie ;
- **le résultat des parties dépend du site** : les jeux tournent sur le serveur, et le smart contract croit le serveur sur parole quand il déclare un gagnant ;
- **aucun tirage au sort ne désigne le gagnant** : le hasard ne sert qu'à générer un contenu identique pour les deux joueurs, vérifiable après la partie. Dans les jeux en temps réel, la latence compte.

## 1. Ce qui ne demande de faire confiance à personne

Ces garanties sont dans le code du smart contract `contracts/Arena.sol`, déployé sur Avalanche. Le site vérifie avant chaque dépôt que le code du coffre est exactement celui-là (empreinte `ARENA_RUNTIME_HASH`, affichée sur la page « Comment ça marche »).

### Garde des fonds

- Les AVAX déposés sont dans le coffre, le smart contract lui-même. Seules ses fonctions peuvent les déplacer, et il refuse les envois directs.
- Les AVAX ne peuvent sortir du coffre que vers :
  - la trésorerie, pour les frais d'une victoire (`settle`) ;
  - le joueur lui-même, pour un retrait (`cashOut`) ou une sortie forcée (`forceExit`).
- **Le serveur ne peut pas s'envoyer d'argent.** Aucune fonction ne verse les fonds d'un joueur à l'arbitre. `cashOut` paie obligatoirement le propriétaire de la place.
- **Le serveur ne peut pas jouer dans son propre coffre** : `deposit` refuse l'adresse de l'arbitre.
- Chaque serveur a son propre coffre : un arbitre ne peut agir que sur le contrat qu'il a déployé.

### Sortie sans le serveur

Si le serveur disparaît, refuse les retraits ou perd sa clé :

1. le joueur appelle `requestExit` depuis son wallet (page Portefeuille du site, ou directement sur Snowtrace) ;
2. au moins 60 s plus tard, il appelle `forceExit` ;
3. le contrat lui rend **tout son solde**, sans frais et sans signature du serveur.

### Frais

- 2 % de chaque gain, vers la trésorerie `0x30C33f0990F0E58f7e4845A4fEbdB75eF125C4d1`. Le taux et l'adresse sont des constantes du contrat (`FEE_BPS`, `TREASURY`).
- Il n'existe ni clé admin, ni fonction de configuration, ni pause.
- Dépôts, retraits, sorties forcées, égalités et annulations : aucun frais.

### Exactement une fois

Chaque `settle` et chaque `cashOut` porte un numéro de séquence (`nonce`) qui doit être égal au `nextNonce` du coffre. Une même opération ne peut donc pas être appliquée deux fois, même si le serveur la renvoie après un redémarrage.

### Pas de mise à jour possible

Le contrat n'a ni proxy, ni clé admin : une fois déployé, son code ne peut plus changer, pas même par celui qui l'a déployé. Les garanties ci-dessus sont donc définitives pour un coffre donné. En contrepartie, un bug ne peut pas être corrigé sur place : il faudrait déployer un nouveau coffre et retirer ses fonds de l'ancien.

Le code publié sur Snowtrace (voir [DEPLOY.md](DEPLOY.md), section 6) permet à chacun de comparer le contrat déployé au code de GitHub.

## 2. Ce qui demande de faire confiance au site

### Le serveur décide des résultats

Les jeux tournent sur le serveur. Le contrat ne voit pas les parties : quand le serveur envoie `settle(gagnant, perdant, montant)`, le contrat vérifie seulement que le perdant a assez de solde.

Un serveur malhonnête, ou une clé d'arbitre volée, peut donc :

- **inventer des victoires pour un complice.** Le complice joue avec un autre wallet, et le serveur déclare qu'il a battu tout le monde. L'interdiction faite à l'arbitre de déposer dans son coffre ne l'empêche pas : il suffit d'un second wallet. Ce qui est exposé, c'est **tout votre solde dans le coffre**, pas seulement la mise en cours ;
- **agir pendant les 60 s de la sortie forcée.** La sortie forcée protège contre un serveur **absent**, pas contre un serveur **malveillant** qui reste actif : il peut enregistrer une fausse défaite avant votre `forceExit` ;
- **refuser de vous laisser jouer**, vous déconnecter, ou fermer le coffre aux dépôts. Votre argent reste récupérable ;
- **favoriser certains joueurs** : latence, nourriture, position des autres serpents, contenu de la partie connu à l'avance (voir ci-dessous).

Le code est public, mais rien ne prouve que le serveur exécute ce code-là.

### Contenu équitable : ce qu'il prouve et ce qu'il ne prouve pas

**Aucun tirage au sort ne désigne le gagnant.** SolArena ne propose pas de jeux de hasard : le hasard sert seulement à générer le contenu d'une partie (délais avant le GO et pièges, phrase à taper, calculs, consignes de Couleurs, disposition des cartes, position et taille des cibles, service de la balle), et ce contenu est **le même pour les deux joueurs**.

1. le serveur publie `serverSeedHash = sha256(serverSeed)` à la création du défi ;
2. chaque joueur fournit un `clientSeed` ;
3. le contenu est calculé à partir de `R = sha256(serverSeed || creatorSeed || opponentSeed)` par les générateurs du SDK, les mêmes sur le serveur et dans le site ;
4. le serveur révèle `serverSeed` après la partie. Le site recalcule le contenu et affiche « Vérifié ✓ » si tout correspond.

Ce mécanisme **prouve** que le serveur n'a pas choisi ni modifié le contenu après avoir vu les graines des joueurs, et que les deux joueurs ont reçu le même contenu.

Il **ne prouve pas** que le serveur est neutre :

- le serveur connaît `serverSeed` et la graine du créateur avant que l'adversaire ne rejoigne. Il connaît donc le contenu de la partie (phrase, calculs, cartes, cibles, grilles, résultat du pile ou face qui décide qui commence) dès le début, et pourrait le transmettre à un complice ;
- à la Mémoire, la grille est cachée sur le serveur : un serveur malhonnête pourrait la révéler à un joueur ;
- à Pierre-Feuille-Ciseaux, le serveur voit le premier choix avant le second ;
- le serveur décide de l'ordre d'arrivée des actions (premier clic, première bonne réponse, premier à finir la phrase) ;
- le pile ou face qui décide qui commence (Morpion, Aligne 4, Mémoire, Pipopipette) se recalcule après la partie, mais il ne change jamais le gagnant à lui seul.

### Latence et jeux en temps réel

Dans les jeux où la vitesse compte, c'est en général l'**heure de réception par le serveur** qui fait foi :

- **Duel de réflexes** : le navigateur mesure ton temps de réaction entre l'affichage de GO et ton clic, ce qui enlève l'effet du ping. Le serveur retient le plus petit de ce temps et du temps qu'il mesure lui-même : un navigateur ne peut pas annoncer plus que ce que le serveur a vu, mais un client modifié peut annoncer moins (jusqu'à 100 ms, sous quoi le clic compte comme anticipé). Un clic sur le piège bleu arrive lui aussi avec le ping : s'il atteint le serveur après la fin du piège, il compte quand même comme un départ anticipé, puisque GO n'est pas encore donné ;
- **Viseur** : chaque joueur a sa propre suite de cibles (la même pour les deux) et la cible suivante apparaît dès le clic, sans attendre le serveur. Le ping ne fait donc pas perdre de cibles ; seule compte la course à 20 cibles touchées ;
- **Couleurs** et **Intrus** : la première bonne réponse reçue par le serveur prend le point, à quelques dizaines de millisecondes près ;
- **Motos** : la partie tourne sur le serveur (de 12 à 20 pas par seconde : les motos accélèrent pendant la manche). Un virage arrive avec votre ping de retard, d'où une file de 2 virages d'avance ;
- **Raquettes** : la partie tourne sur le serveur (60 images par seconde, état envoyé 30 fois par seconde). Votre raquette suit la position envoyée avec votre ping de retard ;
- **Snake Arena** : vos commandes sont appliquées à leur arrivée. Un ping élevé retarde vos virages ;
- **Calcul mental** et **Frappe éclair** : à quelques dizaines de millisecondes près, la première réponse reçue gagne.

Les jeux au tour par tour (Morpion, Aligne 4, Mémoire, Pipopipette, Pierre-Feuille-Ciseaux) ne dépendent pas de la latence : chaque coup a un délai de plusieurs secondes.

Jouez sur un serveur proche de vous, et évitez les gros enjeux avec une connexion instable : un joueur déconnecté plus de 30 s perd la partie.

### Bots et triche

Le serveur valide chaque action (case libre, clic dans la cible, texte exact, réponse juste), mais il ne peut pas savoir si un humain joue :

- un bot clique plus vite qu'un humain (réflexes, viseur), lit instantanément une couleur ou un intrus et calcule instantanément (calcul mental) ;
- à la Frappe éclair, le serveur refuse une vitesse impossible (moins de 30 ms par caractère en moyenne), mais un bot peut taper juste sous cette limite ;
- le Morpion est un jeu résolu, et un ordinateur joue parfaitement à Aligne 4 : contre un bot, on ne peut que faire match nul ou perdre ;
- un même joueur peut contrôler deux wallets.

Ne misez gros que contre des joueurs que vous connaissez.

### Le joueur qui perd ne peut pas fuir

Les mises en cours sont bloquées par le serveur, pas sur la chaîne. Un joueur qui perd pourrait tenter `requestExit` puis `forceExit` pour partir avec sa mise. C'est inefficace :

- le serveur enregistre une défaite tout de suite, bien avant les 60 s ;
- dès qu'il voit une demande de sortie, il annule les défis ouverts du joueur, compte un duel en cours comme perdu et retire son serpent de l'arène.

Si le serveur est en retard de plus de 60 s sur la chaîne, une défaite peut échouer faute de solde. Elle est alors abandonnée et journalisée.

## 3. Ce qui limite les risques

- **Code ouvert** (licence MIT) : contrat, serveur, application et SDK.
- **Journal public.** Chaque victoire émet un événement `Settled(nonce, winner, loser, amount, fee, game, gameId)`, visible sur Snowtrace. Chaque retrait émet `CashedOut`. Les places (`seatOf`, `getSeats`) affichent aussi en clair `won`, `lost`, `games`, `deposited` et `withdrawn`.
- **Tout le monde peut auditer.** En lisant les transactions du coffre, on repère un wallet qui gagne toujours, des victoires sans partie visible, ou des gains contre des joueurs qui demandaient à sortir.
- **Réputation.** Un serveur est identifié par son adresse d'arbitre et son coffre. Son historique est public et ne s'efface pas.
- **N'importe qui peut lancer son propre serveur**, ou jouer chez un groupe de confiance.
- **Exposition limitée.** Ne déposez que ce que vous comptez jouer, et retirez vos gains souvent.

## 4. Application, wallet et RPC

- L'application est un site statique. Une version publiée sur IPFS est identifiée par son CID et ne peut pas être modifiée en silence. Un nom de domaine, lui, peut être redirigé vers un autre site.
- Un site modifié pourrait vous faire signer une transaction qui envoie vos AVAX ailleurs. Avant de signer un dépôt, vérifiez dans le wallet que la transaction appelle `deposit` sur l'adresse du coffre affichée par le site, et que ce contrat est vérifié sur Snowtrace.
- Un RPC malveillant peut afficher de fausses informations, mais il ne peut ni signer à votre place ni modifier une transaction signée.
