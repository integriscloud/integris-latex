# Catalogue des modèles publics d'Integris LaTeX

Référence du lot Perfectionnement V1 (voir `docs/spec.md`, « Bibliothèque de modèles publics »).
Chaque famille est proposée sous forme de catalogue, validée, puis construite. Chaque modèle existe
en français et en anglais, propose la palette de couleurs dans l'assistant (vert et or, bleu nuit,
bordeaux, noir et blanc), montre deux pages d'aperçu et compile entièrement en moins de 20 s.

État : ✅ construit et publié · Prêt, à valider : construit, en attente de validation · 🔨 en cours · ⏳ à construire.

## Famille 1 : Mémoires et rapports (35 modèles ; catalogue validé le 24 novembre 2026, protocole de recherche ajouté le même jour ; construits, validés le 25 novembre 2026)

Les cinq modèles d'un type couvrent les cinq styles. Les trente pages de garde sont toutes
différentes.

### Mémoire de Licence

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Horizon (`licence-horizon`) | Moderne | Large bande diagonale en bas de page, titre très gras aligné à gauche, numéros de chapitres en grands chiffres détourés | Montserrat | ✅ |
| Parchemin (`licence-parchemin`) | Classique | Composition centrée, double filet encadrant la page, petites capitales, médaillon ovale pour le logo | EB Garamond | ✅ |
| Tissage (`licence-tissage`) | Coloré | Colonne latérale de motifs tissés (losanges, chevrons), titre en blanc sur un bloc de couleur | Raleway, Source Serif | ✅ |
| Épure (`licence-epure`) | Sobre | Page presque blanche, un seul filet vertical, titre en graisse légère, informations en petites capitales en pied de page | Source Serif, Source Sans | ✅ |
| Faculté (`licence-faculte`) | Institutionnel | En-tête officiel en trois colonnes (ministère, université, logo), cartouche encadré du titre, jury en tableau | Libertinus | ✅ |

### Mémoire de Master

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Toge (`memoire`) | Moderne | Bandeau géométrique, cercles et triangle doré, chapitres numérotés 01, 02… | Libertinus | ✅ |
| Académie (`master-academie`) | Classique | Titre centré entre deux filets, fleuron dessiné, double cadre à losanges, chapitres en chiffres romains | Cochineal | ✅ |
| Prisme (`master-prisme`) | Coloré | Mosaïque de triangles facettés (TikZ, graine fixe) sur la moitié haute, titre en blanc, chapitres sur bandeau en mosaïque | Fira Sans, Crimson Pro | ✅ |
| Ligne (`master-ligne`) | Sobre | Grande typographie seule, année géante en filigrane, filets fins, aucune forme | Inter | ✅ |
| Rectorat (`master-rectorat`) | Institutionnel | En-tête officiel (ministère ; pays et devise), double cadre, deux logos, cartouche du titre avec numéro d'ordre, jury en tableau | Kp-Fonts | ✅ |

### Thèse de doctorat

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Orbite (`these-orbite`) | Moderne | Arcs et cercles concentriques depuis un coin, mention « Thèse de doctorat » en pastille | Fira Sans, Libertinus | ✅ |
| Doctorale (`these-doctorale`) | Classique | Page de titre traditionnelle (« présentée pour obtenir le grade de Docteur », école doctorale), jury complet avec rôles | EB Garamond | ✅ |
| Strates (`these-strates`) | Coloré | Bandes horizontales empilées de hauteurs inégales (couches géologiques), titre dans une bande blanche | Lato | ✅ |
| Manuscrit (`these-manuscrit`) | Sobre | Typographie seule sur une grille stricte, grande marge à gauche, titre en italique | Crimson Pro | ✅ |
| Cotutelle (`these-cotutelle`) | Institutionnel | Rangée de trois logos partenaires, cartouche de l'école doctorale, numéro d'ordre, jury en tableau | Source Serif | ✅ |

Le jury complet vient des champs de l'assistant (président, rapporteur, directeur, co-directeur) ;
chaque style ajoute `\JuryMembres` pour les autres membres, modifiable dans le projet.

### Rapport de stage

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Solaire (`rapport`) | Coloré | Couverture en couleur pleine page, cercles superposés et frise du stage (structure, période, année) ; modèle assemblé | IBM Plex | ✅ |
| Atelier (`stage-atelier`) | Moderne | Moitié gauche en couleur avec le titre, moitié droite en emplacement d'image hachuré (« photo de l'entreprise ») | Montserrat, Source Sans | ✅ |
| Registre (`stage-registre`) | Classique | Couverture encadrée, titre centré, cartouche en bas (entreprise, école, période) à filets fins | Libertinus | ✅ |
| Carnet (`stage-carnet`) | Sobre | Fond en grille de points discrète, titre à gauche, frise des dates du stage dès la couverture | Source Sans | ✅ |
| Convention (`stage-convention`) | Institutionnel | En-tête double école et entreprise (deux logos), mention « fin de cycle », tableau d'identification (stagiaire, maître de stage, tuteur) | XCharter | ✅ |

### Rapport de projet

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Sprint (`projet-sprint`) | Moderne | Diagonale vive, titre géant, badges sur la couverture (équipe, durée, statut) | Raleway | ✅ |
| Calque (`projet-calque`) | Coloré | Fond de couleur avec grille de plan technique, cartouche d'ingénieur en bas à droite (auteur, version, date) | IBM Plex Mono et Sans | ✅ |
| Cahier (`projet-cahier`) | Classique | Bande verticale de reliure, étiquette encadrée au centre avec le titre | Cochineal | ✅ |
| Synthèse (`projet-synthese`) | Sobre | Titre puis résumé de direction de quatre lignes dès la couverture, un seul filet | Source Serif | ✅ |
| Comité (`projet-comite`) | Institutionnel | Logos, membres de l'équipe en tableau avec leurs rôles, encadrant, cartouche de suivi des versions | Lato | ✅ |

L'équipe, la durée, la version et le statut n'ont pas de champ dans l'assistant : chaque style les
fournit en macros modifiables (`\Equipe`, `\DureeProjet`, `\Version`, `\Statut`), avec des valeurs
neutres par défaut décrites en tête du style.

### Page de garde seule (une page ; aperçu d'une seule page)

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Monogramme (`garde-monogramme`) | Moderne | Initiales du titre en filigrane géant, typographie très grasse | Montserrat | ✅ |
| Lettrine (`garde-lettrine`) | Classique | Composition centrée, ornement, double filet, lettrine sur la première ligne du titre | EB Garamond | ✅ |
| Mosaïque (`garde-mosaique`) | Coloré | Grille de carrés et de quarts de cercle colorés en haut de page, façon Bauhaus | Fira Sans | ✅ |
| Silence (`garde-silence`) | Sobre | Titre seul en bas à gauche, une ligne d'informations, tout le reste vide | Crimson Pro | ✅ |
| Officielle (`garde-officielle`) | Institutionnel | Format administratif courant en Afrique de l'Ouest : ministère à gauche, pays et devise à droite (choix du pays dans l'assistant) | Libertinus | ✅ |

Chaque page de garde propose aussi les trois couvertures conformes (Burkina, ESI Master, ISFP) dans
l'assistant, en un seul choix de couverture (décision du 24 novembre 2026).

### Protocole de recherche (plan provisoire)

Structure commune : thème, auteur, directeur ; I. Problématique (question principale, QS1…, objectif
général, OS1…, H1…) ; II. Démarche méthodologique envisagée ; III. Tableau de cohérence ; IV. Plan
détaillé.

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Jalon (`protocole-jalon`) | Moderne | Frise verticale QS → OS → H en pastilles numérotées dans la marge, parties I à IV en grands numéros | Montserrat, Source Serif | ✅ |
| Mémorandum (`protocole-memorandum`) | Classique | Note académique : en-tête à double filet, parties en petites capitales, tableau de cohérence à filets fins | Libertinus | ✅ |
| Boussole (`protocole-boussole`) | Coloré | Un bloc de couleur par partie (I à IV), tableau de cohérence en bandes colorées par question | Fira Sans | ✅ |
| Esquisse (`protocole-esquisse`) | Sobre | Typographie seule, larges marges, numérotation fine, tableau de cohérence sans fond | Inter | ✅ |
| Commission (`protocole-commission`) | Institutionnel | En-tête officiel (ministère, pays et devise), cartouche « Visa du directeur » avec date et signature | Kp-Fonts | ✅ |

Profils : Norme générale Burkina, ESI – Master, ESI – Licence, ISFP (présentation de chaque profil sur la
structure du protocole ; décision du 24 novembre 2026). Chaque style redessine le tableau de
cohérence en gardant ses quatre colonnes.

## Famille 2 : CV (15 modèles ; catalogue validé le 25 novembre 2026 ; tous construits, à valider dans la galerie)

Une page, ou deux pour les CV académiques. Photo affichée par défaut sur tous les CV (silhouette
d'exemple dessinée, ou la photo téléversée dans l'assistant, recadrée au format 3:4) ; case
« Inclure une photo » pour la retirer ; conseil de retrait sur les CV pour logiciels de recrutement
(ATS). Rubriques préremplies et modifiables : expérience, formation, compétences, langues, centres
d'intérêt, références (« Références disponibles sur demande » par défaut, exemple commenté), et
publications pour les CV académiques (biblatex, moteur BibTeX). Contenus d'exemple fictifs :
profil expérimenté, enseignant-chercheur ou premier emploi (`_commun/cv/`) ; chaque CV a sa
personne fictive (prénom et nom de la région) : 8 féminines (Sève, Grand Livre, Chancellerie,
Pilier, Frise, Clair, Chaire, Envol) aux intitulés féminisés, 7 masculines. L'assistant demande
aussi l'accroche (facultative, l'exemple est gardé si elle reste vide).

| Modèle | Style | Idée visuelle | Exemple | Polices | État |
| --- | --- | --- | --- | --- | --- |
| Préfecture (`cv-prefecture`) | Institutionnel | Fonction publique : une colonne, nom centré en petites capitales, filets fins, dates dans la marge, police à empattements | Expérimenté | Cochineal | Prêt, à valider |
| Grand Livre (`cv-grand-livre`) | Sobre | Banque : bandeau plein avec le nom en blanc, deux colonnes équilibrées, compétences en grille | Expérimenté | IBM Plex Sans | Prêt, à valider |
| Chancellerie (`cv-chancellerie`) | Classique | Très formel : double filet autour de la page, profil encadré de gris clair, titres soulignés, dates à droite | Expérimenté | Baskerville | Prêt, à valider |
| Sève (`cv`) | Moderne | Barre latérale colorée à gauche, photo ronde, compétences en jauges, langues en points, frise | Expérimenté | Source Sans | Prêt, à valider |
| Rive (`cv-rive`) | Moderne | Barre latérale claire à droite, photo carrée, compétences notées par points | Expérimenté | Lato | Prêt, à valider |
| Pilier (`cv-pilier`) | Moderne | Bande étroite sur toute la hauteur avec les coordonnées en icônes, grand nom, rubriques en cartes | Expérimenté | Montserrat, Lato | Prêt, à valider |
| Motif (`cv-motif`) | Coloré | Bandeau à motif géométrique, photo en médaillon qui déborde, titres en couleur d'accent | Expérimenté | Josefin Sans, Nunito | Prêt, à valider |
| Frise (`cv-frise`) | Coloré | Chronologie verticale au centre, expériences alternées à gauche et à droite | Expérimenté | Raleway, Fira Sans | Prêt, à valider |
| Affiche (`cv-affiche`) | Coloré | Nom en très grand, blocs asymétriques, langues et compétences en cercles | Expérimenté | Inter | Prêt, à valider |
| Chaire (`cv-chaire`) | Classique | Académique, deux pages : publications numérotées par catégorie, postes, enseignements | Enseignant-chercheur | EB Garamond | Prêt, à valider |
| Laboratoire (`cv-laboratoire`) | Sobre | Académique, deux pages : années dans la marge, indicateurs calculés, publications par année | Enseignant-chercheur | Roboto, Roboto Mono | Prêt, à valider |
| Envol (`cv-envol`) | Moderne | Premier emploi : formation d'abord, encart « Objectif », compétences en étiquettes | Premier emploi | Comfortaa, Open Sans | Prêt, à valider |
| Tremplin (`cv-tremplin`) | Coloré | Stage ou jeune diplômé : stages et engagements en avant, bandeau de compétences, couleurs fraîches | Premier emploi | Cabin | Prêt, à valider |
| Clair (`cv-clair`) | Sobre | ATS : une colonne, ni icône ni tableau, titres usuels, texte copiable | Expérimenté | Libertinus Sans | Prêt, à valider |
| Linéaire (`cv-lineaire`) | Sobre | ATS compact d'une page : filet de couleur sous les titres, dates à droite | Expérimenté | Carlito | Prêt, à valider |

## Famille 4 : Lettres (1 modèle sur 10 ; lettre de motivation ajoutée à la demande de l'administrateur le 15 décembre 2026 ; catalogue des 9 autres à proposer et valider)

Une page, remplie par l'assistant par étapes (voir `docs/spec.md`, « Lettre de motivation ») :
style (langue, douze palettes ou couleurs personnalisées), expéditeur, destinataire (avec le
service), poste visé, date, disponibilité et points forts, formule d'appel et accroche, deux ou
trois paragraphes de motivations, formule de politesse, signature et pièces jointes. Les données
sont dans `lettre-donnees.tex`, la mise en page dans `main.tex` et `integris-lettre.sty`. Un champ
laissé vide garde le texte d'exemple, signalé « À compléter » en haut du PDF du projet. Contenu
d'exemple fictif, sans nom de personne : « Prénom NOM » (« First name LAST NAME »), « Organisation
Exemple pour l'eau », poste épicène « Responsable du suivi des projets ».

| Modèle | Style | Idée visuelle | Polices | État |
| --- | --- | --- | --- | --- |
| Sève — lettre (`lettre-motivation`) | Moderne | Assortie au CV Sève : barre latérale colorée (plume dans un cercle doré, nom, poste visé, coordonnées, disponibilité, points forts en étiquettes, pièces jointes), destinataire et date à droite, objet sur filet doré, signature soulignée | Source Sans | Prêt, à valider |

## Profils d'établissement

Choisis dans l'assistant, indépendants des couvertures (voir `docs/spec.md`, point 7). Sous chaque
profil : « Selon les consignes publiées par l'établissement — modèle non officiel, sans lien avec
l'établissement ». Aucun logo réel.

| Profil | Couverture conforme | État |
| --- | --- | --- |
| Norme générale Burkina (par défaut) | Oui (deux colonnes ministère / pays et devise), non présélectionnée | Prêt, à valider |
| Université Nazi BONI – ESI – Master | Oui (cadre fin, grille du jury 2 × 2), présélectionnée | Prêt, à valider |
| Université Nazi BONI – ESI – Licence (guide officiel) | Non | Prêt, à valider |
| IAM Ouagadougou – Licence/DTS | Non | Prêt, à valider |
| ISFP – Master (gestion) | Oui (maître de stage à gauche, directeur à droite), présélectionnée | Prêt, à valider |

## Domaines des exemples

Informatique · Santé · Gestion · Droit, lettres et sciences humaines · Sciences de l'ingénieur et
environnement (génie civil, énergie, électricité, agronomie, eau et assainissement) · Aucun exemple
(plan vide commenté). Contenus fictifs, en français et en anglais, références bibliographiques
réelles.

| Domaine | Sujet d'exemple (fictif) | Aperçu de la galerie | État |
| --- | --- | --- | --- |
| Informatique | Plateforme web et mobile de prise de rendez-vous pour un centre hospitalier régional | Prisme | Prêt, à valider |
| Santé | Couverture vaccinale complète des enfants de 12 à 23 mois et facteurs associés dans un district sanitaire | Rectorat | Prêt, à valider |
| Gestion | Déterminants du risque de crédit dans une institution de microfinance (régression logistique) | Ligne | Prêt, à valider |
| Droit, lettres et sciences humaines | Réseaux sociaux et insertion professionnelle des jeunes dans une ville secondaire | Académie | Prêt, à valider |
| Sciences de l'ingénieur et environnement | Modélisation pluie-débit et gestion de la ressource en eau d'un bassin versant sahélien | Toge | Prêt, à valider |
| Aucun exemple | Plan du profil, consignes en commentaires | — | Prêt, à valider |

Chaque domaine fournit les mêmes rubriques en français et en anglais (`_commun/domaines/<domaine>/`),
une équation, un schéma TikZ, un graphique, un tableau, des sigles et cinq ou six références réelles,
toutes citées. Aucun nom de personne ni d'établissement réel dans les exemples.

## Pays et devises de l'en-tête officiel

L'assistant propose ces pays pour les modèles à en-tête officiel (Rectorat, Faculté, Officielle…)
et préremplit la devise, qui reste modifiable. Le Burkina Faso est proposé par défaut. Les devises
restent en français, comme sur les documents officiels, y compris dans la variante anglaise.
Vérifié le 24 novembre 2026 dans des textes officiels (Journal officiel, assemblée, cour constitutionnelle) ou dans leur reproduction officielle par l'OMPI ; le Togo reste à confirmer sur le Journal officiel lui-même.

| Pays | En-tête | Devise | Texte officiel consulté |
| --- | --- | --- | --- |
| Burkina Faso | BURKINA FASO | La Patrie ou la Mort, nous Vaincrons | Assemblée législative de transition, projet de loi constitutionnelle portant révision de la Constitution, texte issu de la commission (dossier n° 106, août 2024) : article 34 réécrit « La devise est : « La Patrie ou la Mort, nous Vaincrons » » au lieu de « UNITE - PROGRES - JUSTICE » ; loi adoptée le 29 octobre 2024, promulguée le 21 novembre 2024 (décret n° 2024-1430 selon *Sidwaya*, quotidien d'État) |
| Côte d'Ivoire | RÉPUBLIQUE DE CÔTE D'IVOIRE | Union – Discipline – Travail | Constitution du 8 novembre 2016 (loi n° 2016-886) à jour de la loi constitutionnelle n° 2020-348 du 19 mars 2020, art. 48 « La devise de la République est : Union, Discipline, Travail » (texte officiel reproduit par WIPO Lex) |
| Mali | RÉPUBLIQUE DU MALI | Un Peuple – Un But – Une Foi | Journal officiel de la République du Mali, numéro spécial n° 05 du 17 mai 2023 (projet de Constitution soumis au référendum, adopté puis promulgué le 22 juillet 2023), art. 30 |
| Niger | RÉPUBLIQUE DU NIGER | Fraternité – Travail – Progrès | Journal officiel de la République du Niger du 31 mars 2025, Charte de la Refondation promulguée par le décret n° 2025-160/P/CNSP du 26 mars 2025 : « La devise de la République est : « Fraternité-Travail-Progrès » » |
| Togo | RÉPUBLIQUE TOGOLAISE | Travail – Liberté – Patrie | Loi n° 2024-005 du 6 mai 2024 portant Constitution, publiée au Journal officiel de la République togolaise (référencée par NATLEX) : « Sa devise est : « Travail - Liberté - Patrie » ». Le site du Journal officiel ne donne pas accès au texte en ligne : vérifié sur des copies du texte (Constitute Project). |
| Bénin | RÉPUBLIQUE DU BÉNIN | Fraternité – Justice – Travail | Cour constitutionnelle du Bénin, Constitution du 11 décembre 1990 à jour de la loi n° 2019-40 du 7 novembre 2019 : « La Devise de la République est "FRATERNITE - JUSTICE - TRAVAIL" » |
| Sénégal | RÉPUBLIQUE DU SÉNÉGAL | Un Peuple – Un But – Une Foi | Constitution du 22 janvier 2001 (loi n° 2001-03) à jour de la loi constitutionnelle n° 2018-14, art. 1er (texte officiel reproduit par WIPO Lex) |

Textes consultés : Constitute Project (textes de la Côte d'Ivoire 2016 rév. 2020, du Mali 2023, du
Togo 2024, du Bénin 1990, du Sénégal 2001), Journal officiel du Niger du 31 mars 2025, presse
burkinabè sur la révision constitutionnelle du 29 octobre 2024 (24heures.bf, Sidwaya). À revérifier
avant chaque publication de la bibliothèque : une révision constitutionnelle peut changer une devise.
