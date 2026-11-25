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
