# Contrat d'un style de modèle assemblé

Un modèle assemblé (docs/spec.md, « Lot Perfectionnement V1 », point 7) ne contient que son style :
la structure vient du profil d'établissement et les textes du domaine choisis dans l'assistant.
Le générateur est `packages/shared/src/template-assembly.ts` ; la bibliothèque commune est dans
`_commun/` (moteur de profils `profils/integris-profil.sty`, couvertures conformes, domaines,
textes). Exemples complets : `memoire/` (Toge), `master-academie/`, `master-prisme/`,
`master-ligne/`, `master-rectorat/`.

## Fichiers

- `<slug>/modele.json` :
  `{ "style": "integris-<nom>", "category": "<type>", "defaultDomain": "<domaine>", "fields": [...] }`.
  `fields` liste les champs de l'assistant que la couverture du style affiche (noms de
  `TEMPLATE_FIELDS`, plus `palette`). Le profil ajoute les siens.
- `<slug>/common/integris-<nom>.sty` : le style, seul fichier du modèle. D'autres fichiers
  `.tex`, `.sty` ou images peuvent l'accompagner dans `common/` s'ils sont indispensables.
- Une entrée dans `PUBLIC_TEMPLATES` (`packages/db/prisma/seed-data/templates.ts`).

## Ce que le style doit fournir

1. `\ProvidesPackage{integris-<nom>}` et, en tête, les crochets du moteur de profils :
   ```latex
   \providecommand{\IntegrisSiPoliceDuModele}[1]{#1}
   \providecommand{\IntegrisJury}{...}      % jury sur une ligne (voir Académie)
   \RequirePackage[T1]{fontenc}
   \IntegrisSiPoliceDuModele{\RequirePackage{...}}   % polices du modèle uniquement ici
   ```
   Le profil peut imposer EB Garamond ou Times : les polices du style ne sont alors pas chargées.
2. Les paquets dont dépendent les textes des domaines et le moteur : `geometry` (marges du
   style ; le profil peut les remplacer), `setspace`, `xcolor`, `graphicx`, `tikz` avec
   `\usetikzlibrary{calc,positioning,arrows.meta,babel}`, `pgfplots` (`compat=1.18`),
   `amsmath,amssymb`, `booktabs,tabularx,array,colortbl`, `caption`, `enumitem`,
   `titlesec,titletoc`, `fancyhdr`, `etoolbox`, `hyperref` (`hidelinks`).
3. Les quatre palettes, avec ces noms de couleurs (valeurs libres, mais lisibles et contrastées) :
   `Primaire`, `PrimaireFonce`, `Accent`, `AccentClair`, `Doux`, `Texte`, `Gris`, choisies par
   `\IntegrisPalette` (`vertor` par défaut, `nuit`, `bordeaux`, `noiretblanc`) — voir Toge.
4. `\def\frenchtablename{Tableau}` et `\newcommand{\integris@fr}[2]{\iflanguage{english}{#2}{#1}}`
   pour les libellés bilingues (aucun texte figé dans une seule langue).
5. `\IntegrisCouverture` : la couverture design, dans un `titlepage`, dessinée en coordonnées
   absolues (TikZ `remember picture, overlay`) pour ne pas dépendre des marges ; elle tient
   toujours sur UNE page, avec un titre long (trois lignes), un sous-titre vide ou rempli, et
   les noms longs. Champs disponibles (macros) : `\Titre \SousTitre \Auteur \Pays \Devise
\Ministere \Etablissement \Ecole \Departement \Filiere \DeFiliere \Option \Laboratoire
\EcoleDoctorale \Entreprise \PeriodeStage \MaitreStage \FonctionMaitreStage \Encadreur
\FonctionEncadreur \CoEncadreur \President \Rapporteur \NumeroOrdre \Annee \LieuDate`.
   Un champ vide ne laisse ni libellé orphelin ni espace (`\ifx\SousTitre\empty … \fi`).
   Emplacement de logo neutre (`\IntegrisLogo`, cadre pointillé « Logo de l'établissement ») :
   jamais de logo réel.
6. Les titres avec `titlesec` (numérotés et `numberless`) : le profil peut les remplacer par
   « CHAPITRE N : TITRE » ou « CHAPITRE N » sur deux lignes. Numéro de chapitre :
   `\thechapter`, ou `\IntegrisNumeroChapitre` pour l'afficher sur deux chiffres (01, 02).
   Table des matières avec `titletoc` ; étiquette de chapitre `\IntegrisEtiquetteTdm{…}` pour
   deux chiffres.
7. En-têtes et pieds avec `fancyhdr` (style `fancy` et `plain`) ; le profil peut imposer un
   numéro centré ou à droite sans en-tête.
8. Légendes avec `caption`, listes avec `enumitem`, style pgfplots `integris` (voir Toge).
   `\source{…}` (ligne « Source : … ») est fourni par le moteur.

## Règles

- Aucune mise en forme du contenu dans le style ne doit casser les textes des domaines
  (`_commun/domaines/*/fr.tex`) : figures TikZ et pgfplots, tableaux booktabs, équations.
- Les cinq couvertures d'un type sont visuellement très différentes entre elles et de celles des
  autres types (voir `docs/catalogue-modeles.md`) ; s'inspirer des tendances, ne rien copier.
- Contenu fictif uniquement ; aucun nom de personne ni d'établissement réel dans le style.
- Temps : compilation à froid < 20 s et première compilation < 8 s dans gVisor
  (`scripts/check-templates.mjs`) ; en pratique < 13 s à froid avec Docker sans gVisor. Pas de
  `siunitx`, `csquotes`, Biber, `tcolorbox [most]` ; un dessin TikZ coûteux et répété (bandeau
  de chapitre) va dans une `savebox` calculée une fois.
- Pièges connus : babel français rend `;:!?` actifs (bibliothèque TikZ `babel`) ; un TikZ
  imbriqué dans un nœud hérite de son ancre (`anchor=center`) ; `\\` dans un groupe entre
  accolades d'un nœud TikZ casse ; `\th` existe déjà ; pgfmath donne des nombres sans unité
  (`*1pt`) ; une `tcolorbox` se prépare dans une `savebox` hors des nœuds TikZ ; les polices
  Inter, kpfonts, fourier-orns n'ont pas toutes les options (vérifier dans l'image).
- Les macros internes du style utilisent le préfixe `integris@` ; celles du moteur `ipr@`.
- La transparence TikZ (`opacity`) coûte cher quand le dessin se répète (0,25 s par passe et par
  chapitre mesurés) : une couleur pleine (`black!7`) et une texture dessinée une fois en tuile.
- En-têtes en minuscules : `\nouppercase{\leftmark}` (fancyhdr). Avec le noyau LaTeX 2026,
  `\MakeLowercase{\leftmark}` laisse les marques en capitales. Les règles d'en-tête utilisent
  `\headwidth`, que le moteur aligne sur la largeur du texte du profil.
- Un dessin rogné (`clip`) compte encore dans la taille de l'image : `\pgfresetboundingbox` après
  des hachures ; `outer sep=0pt` sur les nœuds qui doivent toucher le bord. Un `\hfuzz` réglé hors
  d'un `\parbox` ne s'y applique pas.
- Profil ESI Licence : la table des matières est au début et l'entrée « Bibliographie » n'y
  apparaît qu'après BibTeX ; si la table tombe pile en bas de page, elle prend une page de plus et
  latexmk fait une 4e passe. Garder un peu de marge dans l'espacement des entrées.
- Pas de TikZ (`\tikz`, `remember picture`) dans les entrées de la table des matières ni dans
  des en-têtes ou pieds répétés sans nécessité : chaque entrée ou page ajoutée décale les dessins
  mémorisés et coûte des passes de plus (5 passes et 18 s au lieu de 3 et 10 s mesurés) ; préférer
  des glyphes (`$\blacklozenge$`) et des filets. Un dessin réutilisé se calcule une fois avec
  `\global\setbox`. Dans un titre `titlesec`, un `\vspace` placé avant le titre s'applique après
  sa première ligne : abaisser avec un `\strut` invisible.
- Dans un `\parbox[t]` ou une cellule `p{}`, un `\color` placé avant tout texte décale le contenu
  d'une ligne : commencer par `\leavevmode`. Le profil ESI Licence (14 pt) garde les marges du
  style : avec des marges latérales de plus de 3 cm, les tableaux des domaines débordent.
  Ne pas imposer de police sans empattement à toutes les figures TikZ (les graphiques des
  domaines règlent eux-mêmes la taille de leurs étiquettes).

## Vérifier

```sh
cd packages/db
pnpm exec tsx prisma/assemble.ts <slug> fr <dossier> [profil] [domaine] [couverture]
chmod -R a+rwX <dossier>
docker run --rm --network=none --user "$(id -u):$(id -g)" -e HOME=/tmp -v "<dossier>:/w" -w /w \
  --entrypoint sh integris/texlive:2026 -c \
  'latexmk -norc -r /opt/integris/latexmkrc -pdf -interaction=nonstopmode main.tex >latexmk.out 2>&1; echo $?'
grep -n "^!\|undefined\|(re)run\|Overfull" <dossier>/main.log
```

Planche contact (pas de PIL sur le serveur) : `pdfpages` avec `nup=6x4` dans l'image, puis
`gs -sDEVICE=png16m`. À contrôler : chaque profil du type (`profilesFor`), les deux langues, les
quatre palettes, la couverture conforme quand le profil en décrit une, le plan vide (`aucun`),
un titre long saisi dans l'assistant. Puis `node scripts/check-templates.mjs --runtime runsc
--only <slug>-fr,<slug>-en` pour les temps.

# CV (famille 2)

Un CV assemblé ne contient que son style ; les rubriques et les coordonnées viennent de l'assistant
et des exemples de `_commun/cv/` (`fr.tex`, `en.tex`, `publications.bib`, photo `photo.jpg`,
moteur `integris-cvbase.sty`). Générateur : `packages/shared/src/cv-assembly.ts`. Référence :
`cv/` (Sève).

## Fichiers

- `<slug>/modele.json` :
  `{ "style": "integris-<nom>", "category": "cv", "fields": [], "cv": { "sample": "standard|academique|debutant", "aside": [...], "ats": false, "fontSize": 10 } }`.
  `sample` choisit la personne d'exemple (profil expérimenté, enseignant-chercheur, premier
  emploi) ; `aside` liste les rubriques que le style place dans sa colonne latérale (vide : une
  colonne) ; `ats` : mise en page pour les logiciels de recrutement (l'assistant affiche alors un
  conseil sur la photo) ; `fontSize` : 10 ou 11.
- `<slug>/common/integris-<nom>.sty` : le style, chargé après `integris-cvbase.sty`.

## Ce que le générateur écrit

Assistant v2 (docs/spec.md, point 3 bis) : les données et la mise en page sont séparées.

- `cv-donnees.tex`, seul fichier écrit par le formulaire (et réécrit quand on le rouvre depuis le
  projet) : `\renewcommand` de `\Nom \TitreVise \Telephone \Courriel \Ville \SiteWeb \Accroche`,
  `\Photo` (`photo.jpg` ou rien), `\IntegrisPalette` (et pour `perso`,
  `\IntegrisCouleurPrincipale`, `\IntegrisCouleurAccent`, `\IntegrisCouleurSurAccent`),
  `\IntegrisRubriques` (rubriques cochées), puis le contenu de chaque rubrique :
  `\IntegrisDonnees{<id>}{…}`. Dernière ligne : `% @integris-empreinte <empreinte>`, qui dit si le
  fichier a été modifié à la main.
- `cv-exemples.tex` : les exemples du modèle (`\IntegrisDefExemple{<id>}{…}`). Le moteur compare
  chaque champ et chaque rubrique à son exemple : un exemple gardé tel quel est signalé
  « À compléter » (étiquette sans largeur à droite du titre de la rubrique, encadré en haut de la
  première page pour l'identité, les coordonnées et l'accroche). Les aperçus de la galerie
  définissent `\IntegrisApercuGalerie` et n'en montrent aucun.
- `main.tex` : la mise en page, que le formulaire ne touche jamais :

```latex
\usepackage{integris-cvbase}
\input{cv-exemples}
\input{cv-donnees}
\usepackage{integris-<nom>}
\begin{document}
\begin{IntegrisCV}
\begin{IntegrisLaterale} \IntegrisRubrique{skills}{Compétences} ... \end{IntegrisLaterale} % si aside
\begin{IntegrisPrincipale} \IntegrisRubrique{experience}{Expérience professionnelle} ... \end{IntegrisPrincipale}
\end{IntegrisCV}
```

`\IntegrisRubrique{<id>}{<titre>}` ne dessine que les rubriques cochées : `\Rubrique[<id>]{<titre>}`
puis le contenu (id : experience, education, skills, languages, interests, references,
publications). Commandes de données, dessinées avec celles du style :
`\Experience{poste}{organisme}{lieu}{début}{fin}{\Mission{…}…}` et
`\Formation{diplôme}{établissement}{lieu}{début}{fin}{\Detail{…}}` (fin `\EnCours` pour un poste
actuel) deviennent `\Entree{période}{intitulé}{organisme}{lieu}` suivie de
`\begin{Details}\item …\end{Details}` ou des lignes de détail ; `\Competence{nom}{1 à 5}` ;
`\Langue{langue}{niveau en lettres}{1 à 5}` ; `\Interet{texte}` ; `\ReferencesSurDemande`,
`\Referent{Nom}{Fonction}{Organisme}{Contact}` ou `\Reference{Nom}{Fonction, organisme}{Contact}` ;
`\IntegrisPublications` (biblatex, moteur BibTeX, par type).

## Ce que le style doit fournir

1. `\ProvidesPackage{integris-<nom>}` et, en tête, les crochets du moteur de profils :
   ```latex
   \providecommand{\IntegrisSiPoliceDuModele}[1]{#1}
   \providecommand{\IntegrisJury}{...}      % jury sur une ligne (voir Académie)
   \RequirePackage[T1]{fontenc}
   \IntegrisSiPoliceDuModele{\RequirePackage{...}}   % polices du modèle uniquement ici
   ```
   Le profil peut imposer EB Garamond ou Times : les polices du style ne sont alors pas chargées.
2. Les paquets dont dépendent les textes des domaines et le moteur : `geometry` (marges du
   style ; le profil peut les remplacer), `setspace`, `xcolor`, `graphicx`, `tikz` avec
   `\usetikzlibrary{calc,positioning,arrows.meta,babel}`, `pgfplots` (`compat=1.18`),
   `amsmath,amssymb`, `booktabs,tabularx,array,colortbl`, `caption`, `enumitem`,
   `titlesec,titletoc`, `fancyhdr`, `etoolbox`, `hyperref` (`hidelinks`).
3. Les quatre palettes, avec ces noms de couleurs (valeurs libres, mais lisibles et contrastées) :
   `Primaire`, `PrimaireFonce`, `Accent`, `AccentClair`, `Doux`, `Texte`, `Gris`, choisies par
   `\IntegrisPalette` (`vertor` par défaut, `nuit`, `bordeaux`, `noiretblanc`) — voir Toge.
4. `\def\frenchtablename{Tableau}` et `\newcommand{\integris@fr}[2]{\iflanguage{english}{#2}{#1}}`
   pour les libellés bilingues (aucun texte figé dans une seule langue).
5. `\IntegrisCouverture` : la couverture design, dans un `titlepage`, dessinée en coordonnées
   absolues (TikZ `remember picture, overlay`) pour ne pas dépendre des marges ; elle tient
   toujours sur UNE page, avec un titre long (trois lignes), un sous-titre vide ou rempli, et
   les noms longs. Champs disponibles (macros) : `\Titre \SousTitre \Auteur \Pays \Devise
\Ministere \Etablissement \Ecole \Departement \Filiere \DeFiliere \Option \Laboratoire
\EcoleDoctorale \Entreprise \PeriodeStage \MaitreStage \FonctionMaitreStage \Encadreur
\FonctionEncadreur \CoEncadreur \President \Rapporteur \NumeroOrdre \Annee \LieuDate`.
   Un champ vide ne laisse ni libellé orphelin ni espace (`\ifx\SousTitre\empty … \fi`).
   Emplacement de logo neutre (`\IntegrisLogo`, cadre pointillé « Logo de l'établissement ») :
   jamais de logo réel.
6. Les titres avec `titlesec` (numérotés et `numberless`) : le profil peut les remplacer par
   « CHAPITRE N : TITRE » ou « CHAPITRE N » sur deux lignes. Numéro de chapitre :
   `\thechapter`, ou `\IntegrisNumeroChapitre` pour l'afficher sur deux chiffres (01, 02).
   Table des matières avec `titletoc` ; étiquette de chapitre `\IntegrisEtiquetteTdm{…}` pour
   deux chiffres.
7. En-têtes et pieds avec `fancyhdr` (style `fancy` et `plain`) ; le profil peut imposer un
   numéro centré ou à droite sans en-tête.
8. Légendes avec `caption`, listes avec `enumitem`, style pgfplots `integris` (voir Toge).
   `\source{…}` (ligne « Source : … ») est fourni par le moteur.

## Règles

- Aucune mise en forme du contenu dans le style ne doit casser les textes des domaines
  (`_commun/domaines/*/fr.tex`) : figures TikZ et pgfplots, tableaux booktabs, équations.
- Les cinq couvertures d'un type sont visuellement très différentes entre elles et de celles des
  autres types (voir `docs/catalogue-modeles.md`) ; s'inspirer des tendances, ne rien copier.
- Contenu fictif uniquement ; aucun nom de personne ni d'établissement réel dans le style.
- Temps : compilation à froid < 20 s et première compilation < 8 s dans gVisor
  (`scripts/check-templates.mjs`) ; en pratique < 13 s à froid avec Docker sans gVisor. Pas de
  `siunitx`, `csquotes`, Biber, `tcolorbox [most]` ; un dessin TikZ coûteux et répété (bandeau
  de chapitre) va dans une `savebox` calculée une fois.
- Pièges connus : babel français rend `;:!?` actifs (bibliothèque TikZ `babel`) ; un TikZ
  imbriqué dans un nœud hérite de son ancre (`anchor=center`) ; `\\` dans un groupe entre
  accolades d'un nœud TikZ casse ; `\th` existe déjà ; pgfmath donne des nombres sans unité
  (`*1pt`) ; une `tcolorbox` se prépare dans une `savebox` hors des nœuds TikZ ; les polices
  Inter, kpfonts, fourier-orns n'ont pas toutes les options (vérifier dans l'image).
- Les macros internes du style utilisent le préfixe `integris@` ; celles du moteur `ipr@`.
- La transparence TikZ (`opacity`) coûte cher quand le dessin se répète (0,25 s par passe et par
  chapitre mesurés) : une couleur pleine (`black!7`) et une texture dessinée une fois en tuile.
- En-têtes en minuscules : `\nouppercase{\leftmark}` (fancyhdr). Avec le noyau LaTeX 2026,
  `\MakeLowercase{\leftmark}` laisse les marques en capitales. Les règles d'en-tête utilisent
  `\headwidth`, que le moteur aligne sur la largeur du texte du profil.
- Un dessin rogné (`clip`) compte encore dans la taille de l'image : `\pgfresetboundingbox` après
  des hachures ; `outer sep=0pt` sur les nœuds qui doivent toucher le bord. Un `\hfuzz` réglé hors
  d'un `\parbox` ne s'y applique pas.
- Profil ESI Licence : la table des matières est au début et l'entrée « Bibliographie » n'y
  apparaît qu'après BibTeX ; si la table tombe pile en bas de page, elle prend une page de plus et
  latexmk fait une 4e passe. Garder un peu de marge dans l'espacement des entrées.
- Pas de TikZ (`\tikz`, `remember picture`) dans les entrées de la table des matières ni dans
  des en-têtes ou pieds répétés sans nécessité : chaque entrée ou page ajoutée décale les dessins
  mémorisés et coûte des passes de plus (5 passes et 18 s au lieu de 3 et 10 s mesurés) ; préférer
  des glyphes (`$\blacklozenge$`) et des filets. Un dessin réutilisé se calcule une fois avec
  `\global\setbox`. Dans un titre `titlesec`, un `\vspace` placé avant le titre s'applique après
  sa première ligne : abaisser avec un `\strut` invisible.
- Dans un `\parbox[t]` ou une cellule `p{}`, un `\color` placé avant tout texte décale le contenu
  d'une ligne : commencer par `\leavevmode`. Le profil ESI Licence (14 pt) garde les marges du
  style : avec des marges latérales de plus de 3 cm, les tableaux des domaines débordent.
  Ne pas imposer de police sans empattement à toutes les figures TikZ (les graphiques des
  domaines règlent eux-mêmes la taille de leurs étiquettes).

## Vérifier

```sh
cd packages/db
pnpm exec tsx prisma/assemble.ts <slug> fr <dossier> [profil] [domaine] [couverture]
chmod -R a+rwX <dossier>
docker run --rm --network=none --user "$(id -u):$(id -g)" -e HOME=/tmp -v "<dossier>:/w" -w /w \
  --entrypoint sh integris/texlive:2026 -c \
  'latexmk -norc -r /opt/integris/latexmkrc -pdf -interaction=nonstopmode main.tex >latexmk.out 2>&1; echo $?'
grep -n "^!\|undefined\|(re)run\|Overfull" <dossier>/main.log
```

Planche contact (pas de PIL sur le serveur) : `pdfpages` avec `nup=6x4` dans l'image, puis
`gs -sDEVICE=png16m`. À contrôler : chaque profil du type (`profilesFor`), les deux langues, les
quatre palettes, la couverture conforme quand le profil en décrit une, le plan vide (`aucun`),
un titre long saisi dans l'assistant. Puis `node scripts/check-templates.mjs --runtime runsc
--only <slug>-fr,<slug>-en` pour les temps.

# CV (famille 2)

Un CV assemblé ne contient que son style ; les rubriques et les coordonnées viennent de l'assistant
et des exemples de `_commun/cv/` (`fr.tex`, `en.tex`, `publications.bib`, photo `photo.jpg`,
moteur `integris-cvbase.sty`). Générateur : `packages/shared/src/cv-assembly.ts`. Référence :
`cv/` (Sève).

## Fichiers

- `<slug>/modele.json` :
  `{ "style": "integris-<nom>", "category": "cv", "fields": [], "cv": { "sample": "standard|academique|debutant", "aside": [...], "ats": false, "fontSize": 10 } }`.
  `sample` choisit la personne d'exemple (profil expérimenté, enseignant-chercheur, premier
  emploi) ; `aside` liste les rubriques que le style place dans sa colonne latérale (vide : une
  colonne) ; `ats` : mise en page pour les logiciels de recrutement (l'assistant affiche alors un
  conseil sur la photo) ; `fontSize` : 10 ou 11.
- `<slug>/common/integris-<nom>.sty` : le style, chargé après `integris-cvbase.sty`.

## Ce que le générateur écrit

`main.tex` définit `\Nom \TitreVise \Telephone \Courriel \Ville \SiteWeb \Photo \Accroche`
(chacun peut être vide ; `\Photo` vaut `photo.jpg` ou rien), puis :

```latex
\begin{IntegrisCV}
\begin{IntegrisLaterale} \input{rubriques/competences} ... \end{IntegrisLaterale} % si aside
\begin{IntegrisPrincipale} \input{rubriques/experience} ... \end{IntegrisPrincipale}
\end{IntegrisCV}
```

Chaque rubrique commence par `\Rubrique[<id>]{<titre>}` (id : experience, education, skills,
languages, interests, references, publications) et utilise :
`\Entree{période}{intitulé}{organisme}{lieu}` suivie au besoin d'un paragraphe ou de
`\begin{Details}\item …\end{Details}` ; `\Competence{nom}{1 à 5}` ; `\Langue{langue}{niveau en
lettres}{1 à 5}` ; `\Interet{texte}` ; `\ReferencesSurDemande` ou `\Reference{Nom}{Fonction,
organisme}{Contact}` ; `\IntegrisPublications` (biblatex, moteur BibTeX, par type).

## Ce que le style doit fournir

- Palettes : les teintes réglées à la main de `vertor` (défaut), `nuit`, `bordeaux` et
  `noiretblanc` ; pour les huit autres palettes du moteur et `perso`, une dernière branche appelle
  `\IntegrisCouleursDeBase` et tire chaque couleur du style de `IntegrisPrincipale` et
  `IntegrisAccent` (`!20!white`, `!55!black`…). Le texte posé sur l'accent prend
  `IntegrisSurAccent` (noir ou blanc, au plus lisible). La table des palettes du moteur suit
  `CV_PALETTES` de `packages/shared/src/palettes.ts` (test du seed).
- `\renewenvironment` de `IntegrisCV` (en-tête : nom, titre visé, accroche, coordonnées, photo),
  `IntegrisLaterale` et `IntegrisPrincipale` ; `\renewcommand` des commandes de rubriques. Outils
  du moteur : `\IntegrisSiPhoto{avec}{sans}`, `\IntegrisSiVide{\Macro}{vide}{sinon}`,
  `\IntegrisPhotoImage{largeur}` (portrait 3:4, à recadrer en TikZ pour un cercle ou un carré),
  `\IntegrisNiveauTexte{n}`, `\IntegrisLangue{fr}{en}`.
- Avec ou sans photo, la mise en page reste équilibrée (pas de cadre vide). Un champ vide ne laisse
  ni icône ni séparateur orphelin. Une rubrique retirée ne laisse pas de trou.
- Nombre de pages : celui du catalogue avec l'exemple (une page, ou deux pour un CV académique).
- CV « ATS » : une seule colonne dans l'ordre de lecture, ni icône, ni tableau, ni texte dans des
  dessins TikZ, titres de rubrique usuels en toutes lettres, pas d'espacement de lettres ; le texte
  extrait (`gs -sDEVICE=txtwrite`) se lit dans l'ordre avec les accents.

## Pièges

- `\begin{lrbox}` dans un environnement : la boîte est locale ; la rendre globale
  (`\global\setbox\b=\box\b`) avant de sortir, comme Sève.
- Pas d'`opacity` TikZ répétée ; une jauge ou des points par compétence restent légers.
