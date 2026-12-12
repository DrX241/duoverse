/**
 * L'affaire du phare de Kerbrume — contenu (données uniquement).
 *
 * Résumé de la solution (NE JAMAIS envoyer au client avant la fin de partie) :
 * le soir de la Fête des Brumes, Armelle Pennec, secrétaire de l'Association des
 * Amis du Phare, est montée dans la lanterne avec la clé de l'association, a tiré
 * les rideaux de toile (la lampe n'a jamais été coupée) peu après le départ du
 * dernier bateau (21h52) et a emporté la « Rose des vents ». La boussole exposée
 * était une copie : elle avait vendu l'originale aux enchères en 2009. Elle voulait
 * empêcher l'expertise prévue le lendemain matin. Preuve décisive : la cire à
 * cacheter verte à paillettes dorées retrouvée sur la poignée du rideau.
 */

export type DARole = "field" | "analyst";
export type DADocKind = "testimony" | "report" | "photo" | "record" | "letter" | "schedule";

export interface DADocument {
  id: string;
  chapter: 1 | 2;
  role: DARole;
  title: string;
  kind: DADocKind;
  body: string;
}

export interface DAOption {
  id: string;
  label: string;
}

export interface DAQuestion {
  id: string;
  stage: "intermediate" | "final";
  prompt: string;
  options: DAOption[];
  correctOptionId: string;
  /** Exactly 3 progressive hints. */
  hints: string[];
}

export interface DACase {
  id: string;
  title: string;
  intro: string;
  documents: DADocument[];
  intermediate: DAQuestion;
  finals: DAQuestion[];
  epilogue: string;
}

export const KERBRUME_CASE: DACase = {
  id: "kerbrume",
  title: "L'affaire du phare de Kerbrume",
  intro:
    "Île de Kerbrume, au large du Finistère, le soir du 14 août. Pendant la Fête des Brumes, le phare — devenu un petit musée — a cessé d'être visible depuis le port pendant une quarantaine de minutes. Quand la lumière est revenue, la « Rose des vents », une boussole de marine du XIXe siècle léguée à l'île et exposée dans la lanterne, avait disparu. Aucune porte n'a été forcée. L'agence vous confie l'enquête : l'un·e de vous travaille sur le terrain, l'autre analyse les registres. Vous ne voyez pas les mêmes pièces : parlez-vous.",
  documents: [
    // ───────────────────────── Chapitre 1 — terrain ─────────────────────────
    {
      id: "f1-cafe",
      chapter: 1,
      role: "field",
      title: "Témoignage de Gaëlle Riou, patronne du Café du Port",
      kind: "testimony",
      body:
        "« Un soir de fête, je ne regarde jamais l'horloge, j'ai trop de monde au comptoir. Mais je suis formelle sur un point : le phare s'est éteint quelques minutes à peine après que le dernier bateau a donné son coup de corne pour partir. Je me souviens, je me suis dit : tiens, les derniers touristes vont rentrer dans le noir. La lumière est revenue un peu avant le feu d'artifice, les gens applaudissaient en croyant que ça faisait partie du spectacle. Plus tôt dans la soirée, j'ai vu Gwenaël Tanguy passer devant la terrasse avec sa grosse caisse à outils rouge, il montait vers le haut du port, du côté du phare. Il avait l'air pressé et de mauvaise humeur — mais il est toujours de mauvaise humeur depuis qu'on a fait un musée de son phare. »",
    },
    {
      id: "f1-scene",
      chapter: 1,
      role: "field",
      title: "Notes de scène — salle de la lanterne",
      kind: "report",
      body:
        "Arrivée sur place le 15 août à 7h10. Porte d'entrée du phare fermée à clé, serrure intacte, aucune trace d'effraction. Escalier de 112 marches. Dans la lanterne : la vitrine de la Rose des vents est ouverte et vide, sa petite serrure est intacte — elle a été ouverte avec sa clé. La lampe tourne normalement, l'optique est chaude. Les grands rideaux de toile écrue, qui servent en journée à protéger l'optique du soleil, sont encore à moitié tirés côté port ; quelqu'un les a refermés à la hâte. Sur la poignée en laiton du rideau, une petite trace verte, cireuse, de la taille d'un ongle : prélevée et envoyée au laboratoire (scellé n°3). Pas d'empreintes exploitables sur la rambarde. Au pied de la vitrine, un grain de sable mouillé et rien d'autre.",
    },
    {
      id: "f1-erwan",
      chapter: 1,
      role: "field",
      title: "Audition d'Erwan Le Bihan, électricien chargé de la maintenance",
      kind: "testimony",
      body:
        "« Oui, j'ai une clé du phare, c'est moi qui entretiens la lampe et le moteur de rotation depuis six ans. Le 14 au soir, je n'étais pas sur l'île : j'ai pris le dernier bateau pour aller dormir chez ma sœur à Douarnenez, on fêtait l'anniversaire de mon neveu le lendemain. Et je vais vous dire une chose : cette lampe ne s'éteint pas toute seule. Il y a un programmateur, une alarme et un groupe de secours. Si quelqu'un avait coupé le courant, le secours aurait pris le relais en dix secondes et j'aurais reçu une alerte sur mon téléphone. Je n'ai rien reçu. »",
    },
    {
      id: "f1-armelle",
      chapter: 1,
      role: "field",
      title: "Audition d'Armelle Pennec, secrétaire de l'Association des Amis du Phare",
      kind: "testimony",
      body:
        "« J'habite la petite maison blanche au pied du phare. Ce soir-là, je ne suis pas descendue à la fête : la foule, la musique, ce n'est plus de mon âge. J'étais chez moi, volets fermés, à travailler sur mon livre consacré aux gardiens de Kerbrume — j'en suis au chapitre sur 1912. Je n'ai rien vu, rien entendu. La clé de l'association ? Elle est accrochée dans mon bureau, comme toujours. Si vous voulez mon avis, allez plutôt voir cette experte parisienne, Mme Moreau : elle a tourné autour du phare tout l'après-midi en posant des questions. Cette boussole est inestimable, vous savez. Un objet unique. »",
    },
    {
      id: "f1-toolbox",
      chapter: 1,
      role: "field",
      title: "Photo — caisse à outils au pied du phare",
      kind: "photo",
      body:
        "Photo prise le 15 août à 7h25. Une caisse à outils métallique rouge, cabossée, posée contre le muret au pied du phare, à quelques mètres de la porte. Initiales « G.T. » peintes au pochoir sur le couvercle. À l'intérieur, visibles sur un second cliché : une pince coupante, un rouleau de ruban isolant noir, un multimètre, des cosses électriques neuves encore dans leur sachet, et une bougie d'allumage de moteur. Le couvercle était ouvert, la caisse est humide de rosée : elle a passé la nuit dehors.",
    },
    // ───────────────────────── Chapitre 1 — analyste ─────────────────────────
    {
      id: "a1-ferry",
      chapter: 1,
      role: "analyst",
      title: "Horaires de la vedette Kerbrume ⇄ Douarnenez (été)",
      kind: "schedule",
      body:
        "Départs de Kerbrume, tous les jours du 1er juillet au 31 août : 7h30 — 10h00 — 13h15 — 16h30 — 18h45 — 21h15 (dernier départ). Traversée : 50 minutes. Chaque départ est annoncé par deux coups de corne. ENCADRÉ — Horaires exceptionnels du 14 août (Fête des Brumes) : le départ de 21h15 est supprimé et remplacé par un dernier départ unique à 21h50, afin de permettre aux visiteurs d'assister au début des festivités. Aucun bateau ne quitte l'île après ce départ.",
    },
    {
      id: "a1-program",
      chapter: 1,
      role: "analyst",
      title: "Programme officiel de la Fête des Brumes — 14 août",
      kind: "schedule",
      body:
        "18h00 : ouverture du marché de la mer sur le quai. 19h30 : crêpes et cidre offerts par le comité. 20h30 : concert du bagad de Kerbrume, scène du port. 21h45 – 22h15 : grand tirage de la tombola, animé par Maëlle Kerjean, conservatrice du musée du phare (premier lot : une maquette du phare). 22h15 – 22h40 : fest-noz. 22h40 : feu d'artifice tiré depuis la jetée. 23h00 : bal populaire jusqu'à 1h. En cas de problème technique sur la scène, s'adresser au comité des fêtes.",
    },
    {
      id: "a1-keys",
      chapter: 1,
      role: "analyst",
      title: "Registre des clés du phare de Kerbrume",
      kind: "record",
      body:
        "Le phare (porte d'entrée et vitrine de la lanterne, sur le même anneau) dispose de trois trousseaux numérotés. Trousseau n°1 : Maëlle Kerjean, conservatrice du musée. Trousseau n°2 : Erwan Le Bihan, maintenance électrique et mécanique. Trousseau n°3 : Association des Amis du Phare, confié à sa secrétaire, Mme Armelle Pennec. Dernière vérification des trois trousseaux par la mairie : 1er juin, aucun double déclaré. Toute copie de clé est interdite par arrêté municipal. Le serrurier de Douarnenez confirme n'avoir reçu aucune demande de double depuis 2015.",
    },
    {
      id: "a1-lamp",
      chapter: 1,
      role: "analyst",
      title: "Relevé du programmateur de la lanterne — nuit du 14 au 15 août",
      kind: "record",
      body:
        "Extraction automatique du boîtier de contrôle. Allumage programmé : 14/08 à 20h58 (coucher du soleil). Extinction programmée : 15/08 à 6h41. Alimentation de la lampe : continue sur toute la période, aucune coupure, aucune baisse de tension. Moteur de rotation de l'optique : vitesse nominale (un tour toutes les 20 secondes) sans interruption. Groupe de secours : non sollicité. Alarme : aucune alerte émise. Conclusion technique : la lampe a fonctionné normalement toute la nuit.",
    },
    {
      id: "a1-bank",
      chapter: 1,
      role: "analyst",
      title: "Courrier — relance de la Caisse Maritime à Maëlle Kerjean",
      kind: "letter",
      body:
        "Madame Kerjean, sauf erreur de notre part, votre compte présente un découvert non autorisé de 4 230 € depuis le 2 juillet. Malgré nos précédents courriers, aucune régularisation n'est intervenue. Nous vous invitons à prendre contact avec votre conseiller avant le 31 août afin de convenir d'un échéancier. À défaut, nous serons contraints d'engager une procédure de recouvrement. (Courrier retrouvé ouvert sur le bureau du musée, au rez-de-chaussée du phare.)",
    },
    // ───────────────────────── Chapitre 2 — terrain ─────────────────────────
    {
      id: "f2-inn",
      chapter: 2,
      role: "field",
      title: "Témoignage de Loïc Guivarc'h, aubergiste de l'Auberge des Brisants",
      kind: "testimony",
      body:
        "« Mme Moreau, l'experte, a dîné chez moi avec monsieur le maire de 21h jusqu'à bien après 23h. Ils étaient à la table près de la fenêtre, ils n'ont pas bougé, j'ai servi le homard, puis le far, puis le café. Elle a vu le phare s'éteindre depuis la fenêtre, elle a même dit : “Ça commence bien.” Pendant tout le repas, elle a parlé de la boussole. Elle disait qu'une vraie Rose des vents de Brest porte toujours le poinçon de la Marine sur le cerclage, et que demain matin elle saurait enfin “si c'est la vraie”. Ça a fait rire le maire. Moi, je n'ai pas compris la plaisanterie. »",
    },
    {
      id: "f2-tourist-photo",
      chapter: 2,
      role: "field",
      title: "Photo — la Rose des vents dans sa vitrine (photo d'un visiteur, 7 août)",
      kind: "photo",
      body:
        "Cliché transmis par un visiteur, pris une semaine avant le vol, en gros plan à travers la vitrine. On distingue très nettement la boussole : un cerclage en laiton lisse, parfaitement poli, sans aucune marque ni gravure sur la tranche visible. La rose des vents est peinte en noir et ocre et compte 16 branches. L'aiguille est noire, mate, d'aspect peint. Une petite étiquette en carton indique : « Rose des vents — compas de marine, Brest, vers 1850. Legs de la famille Le Goff, 1974. »",
    },
    {
      id: "f2-desk",
      chapter: 2,
      role: "field",
      title: "Notes et photo — bureau de l'association chez Armelle Pennec",
      kind: "photo",
      body:
        "Visite autorisée du bureau de l'association, dans la maison d'Armelle Pennec, le 15 août à 11h. Sur le crochet, le trousseau n°3 est bien présent. Sur le bureau : une pile d'enveloppes d'invitation pour l'assemblée générale de l'association, toutes fermées par un cachet de cire verte. À côté, un bâton de cire à cacheter vert sombre parsemé de paillettes dorées, dont l'extrémité est fondue et encore brillante ; une bougie, un sceau en laiton aux initiales « AAP ». Mme Pennec explique qu'elle « cachette toutes les invitations à la main, c'est une tradition de l'association ». Personne d'autre sur l'île n'utilise ce type de cire, selon le facteur.",
    },
    {
      id: "f2-neighbor",
      chapter: 2,
      role: "field",
      title: "Témoignage de Joseph Le Floc'h, voisin et ancien gardien du phare",
      kind: "testimony",
      body:
        "« Armelle ? On se connaît depuis cinquante ans. Elle n'a jamais roulé sur l'or, une petite retraite d'institutrice. Et puis à l'automne 2009, d'un coup : toit refait à neuf, une voiture neuve, un voyage aux Açores. Elle a parlé d'un héritage d'une tante de Quimper. Moi, je ne lui ai jamais connu de tante. Le soir de la fête, j'ai vu une lumière de lampe de poche monter dans l'escalier du phare, par les petites fenêtres, un peu avant que tout s'éteigne. Je n'ai pas vu qui c'était, et je n'ai pas vu de bateau, j'étais côté terre. Ah, et j'ai vu Gwenaël redescendre en courant vers le port, les mains vides. »",
    },
    // ───────────────────────── Chapitre 2 — analyste ─────────────────────────
    {
      id: "a2-lab",
      chapter: 2,
      role: "analyst",
      title: "Rapport du laboratoire — scellé n°3 (poignée du rideau)",
      kind: "report",
      body:
        "Analyse de la substance verte prélevée sur la poignée en laiton du rideau de la lanterne. Il ne s'agit ni de peinture, ni de graisse mécanique, ni de cire de bougie ordinaire. Composition : gomme-laque, colophane, pigment vert de chrome et paillettes de mica doré. Conclusion : cire à cacheter traditionnelle, de couleur verte à paillettes dorées, déposée encore tiède ou très récemment manipulée (traces de transfert par le bout d'un doigt ganté de laine). Aucune empreinte digitale exploitable. Aucune trace d'huile, de cambouis ou de ruban isolant.",
    },
    {
      id: "a2-insurance",
      chapter: 2,
      role: "analyst",
      title: "Courrier de l'assureur à la mairie de Kerbrume",
      kind: "letter",
      body:
        "Monsieur le Maire, dans le cadre du renouvellement du contrat couvrant les collections du musée du phare, nous vous confirmons que l'expertise de la « Rose des vents » aura lieu le 15 août à 9h00, sur place, par Mme Solène Moreau, experte agréée. Pour mémoire, la dernière expertise remonte à mars 1998 ; elle décrivait l'objet comme suit : « compas de marine, cerclage en laiton portant le poinçon de la Marine de Brest, rose gravée de 32 aires de vent, aiguille en acier bleui ». Valeur assurée : 40 000 €. Copie de ce courrier adressée à la conservatrice et à l'Association des Amis du Phare.",
    },
    {
      id: "a2-auction",
      chapter: 2,
      role: "analyst",
      title: "Extrait d'un catalogue de vente aux enchères — Paris, novembre 2009",
      kind: "record",
      body:
        "Lot 112 : compas de marine, Brest, vers 1850. Cerclage en laiton insculpé du poinçon de la Marine de Brest, rose gravée de 32 aires de vent, aiguille en acier bleui. Petits chocs. Provenance : collection particulière, Finistère. Adjugé 38 000 € à un collectionneur étranger. Note du registre de l'étude : vendeur domicilié sur une île du Finistère, règlement par virement à un compte personnel. Une copie décorative du même modèle (rose peinte à 16 branches) est vendue dans les boutiques de souvenirs de Concarneau pour 95 €.",
    },
    {
      id: "a2-passengers",
      chapter: 2,
      role: "analyst",
      title: "Capitainerie — liste des passagers du dernier départ du 14 août",
      kind: "record",
      body:
        "Vedette « Ar Vran ». Départ prévu : 21h50. Départ effectif : 21h52 (deux coups de corne), arrivée à Douarnenez à 22h43. 37 passagers, parmi lesquels : M. Erwan Le Bihan (aller simple, billet scanné à l'embarquement à 21h47), une famille de six personnes de Rennes, deux randonneurs belges. Aucun passager n'a été débarqué ni n'est revenu à Kerbrume avant le premier départ du lendemain. Mme Solène Moreau n'apparaît sur aucune liste du 14 août : elle était arrivée la veille.",
    },
    {
      id: "a2-committee",
      chapter: 2,
      role: "analyst",
      title: "Main courante du comité des fêtes — 14 août",
      kind: "record",
      body:
        "21h25 : le groupe électrogène de la scène cale, plus de son ni de lumière sur scène. 21h30 : Gwenaël Tanguy, appelé en renfort, monte chercher une pièce dans son hangar, derrière le phare. 21h40 : il revient sans sa caisse à outils (« trop lourde, je la reprendrai demain »), avec une bougie d'allumage neuve. 21h44 : groupe relancé, la tombola peut commencer. Gwenaël reste à côté du groupe jusqu'à la fin du feu d'artifice, « pour surveiller la bête ». Signé : le président du comité.",
    },
  ],
  intermediate: {
    id: "q-time",
    stage: "intermediate",
    prompt: "À quelle heure le phare a-t-il cessé d'être visible depuis le port ?",
    options: [
      { id: "t-2120", label: "Vers 21h20" },
      { id: "t-2155", label: "Vers 21h55" },
      { id: "t-2220", label: "Vers 22h20" },
      { id: "t-2245", label: "Vers 22h45" },
    ],
    correctOptionId: "t-2155",
    hints: [
      "Un témoin relie l'extinction à un événement sonore précis sur le port.",
      "Le dernier bateau du soir n'est pas forcément celui des horaires habituels : vérifiez s'il y avait quelque chose de particulier le 14 août.",
      "Le soir de la fête, le dernier départ était fixé à 21h50 ; le témoin parle de « quelques minutes à peine » après la corne.",
    ],
  },
  finals: [
    {
      id: "q-culprit",
      stage: "final",
      prompt: "Qui a fait disparaître la Rose des vents ?",
      options: [
        { id: "c-maelle", label: "Maëlle Kerjean, la conservatrice" },
        { id: "c-gwenael", label: "Gwenaël Tanguy, le pêcheur" },
        { id: "c-solene", label: "Solène Moreau, l'experte" },
        { id: "c-erwan", label: "Erwan Le Bihan, l'électricien" },
        { id: "c-armelle", label: "Armelle Pennec, la secrétaire de l'association" },
      ],
      correctOptionId: "c-armelle",
      hints: [
        "La porte et la vitrine ont été ouvertes avec une clé : qui en possède une, et où était chacun vers 21h55 ?",
        "Une personne était sur scène, une autre était en mer. Reste un trousseau dont la détentrice n'a aucun alibi.",
        "Comparez la substance retrouvée sur la poignée du rideau avec ce qu'on trouve sur un certain bureau.",
      ],
    },
    {
      id: "q-motive",
      stage: "final",
      prompt: "Pourquoi la boussole a-t-elle disparu ce soir-là ?",
      options: [
        { id: "m-resell", label: "Pour la revendre à une collectionneuse parisienne" },
        { id: "m-debt", label: "Pour éponger des dettes bancaires" },
        { id: "m-museum", label: "Pour saboter la transformation du phare en musée" },
        { id: "m-expertise", label: "Pour empêcher l'expertise du lendemain, qui aurait révélé que la boussole exposée était une copie" },
        { id: "m-insurance", label: "Pour toucher la prime d'assurance" },
      ],
      correctOptionId: "m-expertise",
      hints: [
        "Qu'était-il prévu le 15 août à 9h00 ?",
        "Comparez la description officielle de la boussole avec ce que montre la photo prise par un visiteur une semaine plus tôt.",
        "L'originale a été vendue en 2009 ; quelqu'un sur l'île a connu une soudaine aisance cette année-là.",
      ],
    },
    {
      id: "q-evidence",
      stage: "final",
      prompt: "Quelle pièce relie directement la coupable à la lanterne ?",
      options: [
        { id: "e-toolbox", label: "La caisse à outils rouge au pied du phare" },
        { id: "e-wax", label: "La cire à cacheter verte à paillettes dorées sur la poignée du rideau" },
        { id: "e-bank", label: "La relance bancaire trouvée au musée" },
        { id: "e-lamp", label: "Le relevé du programmateur de la lanterne" },
        { id: "e-inn", label: "La phrase de l'experte au dîner : « Ça commence bien »" },
      ],
      correctOptionId: "e-wax",
      hints: [
        "Cherchez une trace laissée sur place, pas un mobile.",
        "Le laboratoire a identifié une substance très particulière, que presque personne n'utilise sur l'île.",
        "Cire verte, paillettes dorées : où d'autre en a-t-on vu ?",
      ],
    },
  ],
  epilogue:
    "Le phare ne s'est jamais éteint : sa lampe a brillé toute la nuit, comme le prouve le programmateur. Vers 21h55, juste après le départ de la vedette de 21h52 — le dernier bateau exceptionnel de la Fête des Brumes —, Armelle Pennec est montée dans la lanterne avec le trousseau n°3 de l'association et a tiré les rideaux de toile pour masquer la lumière. Maëlle Kerjean animait la tombola sur scène, Erwan Le Bihan était à bord de la vedette, Gwenaël Tanguy surveillait le groupe électrogène et Solène Moreau dînait avec le maire : tous avaient un alibi. Armelle, non. En manipulant la poignée du rideau, elle y a laissé une trace de la cire à cacheter verte à paillettes dorées qu'elle venait d'utiliser pour les invitations de l'association. Son mobile ? En 2009, elle avait remplacé la véritable Rose des vents — poinçon de Brest, 32 aires, aiguille d'acier bleui — par une copie de boutique à 16 branches, et vendu l'originale 38 000 € aux enchères. L'expertise prévue le 15 août à 9h00 aurait tout révélé. La copie a été retrouvée au fond de son puits. Les dettes de Maëlle, la colère de Gwenaël et la curiosité de Mme Moreau n'étaient que des fausses pistes. Le maire a promis de tout faire pour racheter la vraie boussole.",
};
