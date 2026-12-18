import { fairStream, readU32le } from '../crypto';

export const TYPING_MAX_MS = 90_000;
export const TYPING_MIN_MS_PER_CHAR = 30;
export const TYPING_MAX_TEXT = 300;

export const TYPING_SENTENCES: readonly string[] = [
  "Le 14 juillet, vers 23 h, le feu d'artifice illuminera la tour Eiffel : venez tôt pour avoir une place !",
  "Combien de croissants veux-tu ? J'en prends 3 au beurre et 2 aux amandes, merci beaucoup !",
  'Attention : le TGV de 18 h 45 partira du quai 7 (et non du quai 4) ce soir, à cause des travaux.',
  "Ma grand-mère a 87 ans ; elle fait encore 5 km à vélo chaque matin, même en plein hiver.",
  'Score final : 3 à 2 ! Quel match incroyable, surtout les 10 dernières minutes de la rencontre.',
  'Pour ce gâteau, il faut 250 g de farine, 200 g de sucre et une bonne dose de patience.',
  "Qui a mangé les 12 chocolats ? Le chien, évidemment, mais il refuse toujours d'avouer son crime.",
  "Rendez-vous lundi à 9 h devant le musée ; n'oubliez surtout pas vos billets d'entrée !",
  "En 1969, Neil Armstrong a marché sur la Lune : un petit pas pour l'homme, paraît-il.",
  "Le Mont-Blanc dépasse les 4800 mètres : son sommet reste blanc toute l'année, même en août.",
  'Paul a gagné 2 places pour le concert de samedi (rang 5, juste devant la scène) : quelle chance !',
  'Il reste 3 jours avant les vacances ; Julie a déjà préparé sa valise, son masque et ses palmes.',
  'Le code du portail est 4927 : tape-le vite, puis referme bien derrière toi, sinon le chien sort !',
  "Sur 30 élèves, 18 préfèrent les maths et 12 le français : qui a dit que c'était facile ?",
  'Le bus 42 passe toutes les 8 minutes, sauf le dimanche, où il faut parfois attendre 20 minutes.',
  'Mets 2 cuillères de miel, une pincée de sel, puis laisse cuire 35 minutes à 180 degrés.',
  'Où as-tu rangé mes clés ? Je les cherche depuis 10 minutes et je vais encore être en retard !',
  'Le record du club ? 42 secondes au 200 mètres, établi par Inès en mai 2019, sous la pluie.',
  'Nous serons 6 à table : papa, maman, mes 2 cousins, mon oncle Marc et moi, bien sûr.',
  "Le marché ouvre à 7 h 30 ; à 8 h, il n'y a déjà plus une seule fraise ni la moindre cerise !",
  'Lucas a lu 3 romans en une semaine : un polar, une saga de science-fiction et une BD.',
  "La réunion est décalée à jeudi, 14 h 15, salle B (au 2e étage, à gauche de l'ascenseur).",
  "Bonne nouvelle : la piscine rouvre samedi ! Les horaires restent les mêmes qu'avant les travaux.",
  "Le chat a renversé 2 pots de fleurs, puis il s'est endormi sur le clavier, très fier de lui.",
  "Chaque été, Léa et Hugo grimpent jusqu'au refuge (2100 m) pour voir le lever du soleil.",
  'Il pleuvra demain sur Brest, Rennes et Nantes ; à Nice, en revanche, il fera 26 degrés !',
  'Peux-tu me prêter 5 euros ? Je te les rends vendredi, promis, avec un café en plus.',
  'Le train numéro 6203 est annoncé avec 15 minutes de retard : merci de votre patience.',
  'Mon frère a mis 47 minutes pour finir son puzzle de 500 pièces : un vrai record, selon lui !',
  "Pour gagner, il faut aligner 4 jetons de la même couleur, à l'horizontale ou en diagonale.",
  "Le phare de l'île s'allume à 21 h et guide les bateaux jusqu'au port, même par gros temps.",
  'Elle a planté 12 tomates, 6 courgettes et 3 pieds de basilic : vive le potager du balcon !',
  "Silence, ça tourne ! Scène 8, prise 3 : action, et cette fois sans rire, s'il vous plaît.",
  "Notre équipe a marqué 105 points ce soir ; c'est une première depuis le début de la saison.",
  'Vite, le gâteau brûle ! Sors-le du four, éteins tout et ouvre grand toutes les fenêtres.',
  'Il y a 365 jours dans une année, sauf les années bissextiles, qui en comptent 366.',
  "Le facteur a sonné 2 fois ce matin (colis urgent) ; personne n'a entendu, évidemment.",
  "Pourquoi le ciel est-il bleu ? Parce que l'air diffuse surtout la lumière bleue du soleil.",
  'Le musée est gratuit le 1er dimanche du mois : venez nombreux, mais pas tous en même temps !',
  'Hier soir, 3 hérissons ont traversé le jardin ; le chien les a regardés sans bouger une oreille.',
  'Mon mot de passe ? Certainement pas 1234 : il fait au moins 12 caractères, chiffres compris !',
  'La course débute à 10 h précises ; les 500 coureurs partiront du pont, côté rive gauche.',
  "Range ta chambre, s'il te plaît : on ne voit même plus le tapis (ni le sol, d'ailleurs) !",
  "Le volcan s'est réveillé en 2021 ; depuis, des milliers de curieux viennent l'observer.",
  'Quelle heure est-il ? Déjà 19 h 40 ! Le film commence dans 20 minutes, dépêche-toi un peu.',
  "J'ai compté 27 étoiles filantes cette nuit ; mon souhait ? Je le garde pour moi, bien sûr !",
];

export function typingSentenceIndex(r: Uint8Array): number {
  return readU32le(fairStream(r, 0), 0) % TYPING_SENTENCES.length;
}

export function typingSentence(r: Uint8Array): string {
  return TYPING_SENTENCES[typingSentenceIndex(r)]!;
}

export function typingNormalize(typed: string): string {
  return typed.replace(/[‘’ʼ′]/g, "'").replace(/[    ]/g, ' ');
}

export function typingProgress(sentence: string, typed: string): number {
  const t = typingNormalize(typed);
  const n = Math.min(sentence.length, t.length);
  let i = 0;
  while (i < n && sentence.charCodeAt(i) === t.charCodeAt(i)) i++;
  return i;
}

export function typingTooFast(chars: number, elapsedMs: number): boolean {
  return chars > 0 && elapsedMs < chars * TYPING_MIN_MS_PER_CHAR;
}
