// Excerpt of the real main.tex of the thesis template shown by the demonstration of the home
// page, with its fictional data (packages/db/prisma/templates/memoire). Generated with the
// pictures of public/home/docs. The CV and the letter write their data files from demo-data.ts.

export const DEMO_SOURCES = {
  fr: {
    memoire: [
      '\\documentclass[12pt,a4paper,oneside]{report}',
      '% Couleurs du document : vertor (vert et or), nuit (bleu nuit), bordeaux ou noiretblanc',
      '\\newcommand{\\IntegrisPalette}{vertor} % @field palette',
      "% Profil d'établissement, domaine des exemples et couverture choisis dans l'assistant",
      '\\newcommand{\\IntegrisProfilChoisi}{burkina} % @field profile',
      '\\newcommand{\\IntegrisDomaine}{ingenieur} % @field domain',
      '\\newcommand{\\IntegrisCouvertureChoisie}{design} % @field cover',
      '\\usepackage[french]{babel}',
      '\\usepackage{integris-profil}',
      '\\input{profil}',
      '\\IntegrisPolice',
      '\\usepackage{integris-memoire}',
      '\\IntegrisAppliquerProfil',
      '\\input{couverture-conforme}',
      '\\usepackage[backend=bibtex, style=authoryear, maxcitenames=2, uniquename=false]{biblatex}',
      '\\addbibresource{references.bib}',
    ],
  },
  en: {
    memoire: [
      '\\documentclass[12pt,a4paper,oneside]{report}',
      '% Couleurs du document : vertor (vert et or), nuit (bleu nuit), bordeaux ou noiretblanc',
      '\\newcommand{\\IntegrisPalette}{vertor} % @field palette',
      "% Profil d'établissement, domaine des exemples et couverture choisis dans l'assistant",
      '\\newcommand{\\IntegrisProfilChoisi}{burkina} % @field profile',
      '\\newcommand{\\IntegrisDomaine}{ingenieur} % @field domain',
      '\\newcommand{\\IntegrisCouvertureChoisie}{design} % @field cover',
      '\\usepackage[english]{babel}',
      '\\usepackage{integris-profil}',
      '\\input{profil}',
      '\\IntegrisPolice',
      '\\usepackage{integris-memoire}',
      '\\IntegrisAppliquerProfil',
      '\\input{couverture-conforme}',
      '\\usepackage[backend=bibtex, style=authoryear, maxcitenames=2, uniquename=false]{biblatex}',
      '\\addbibresource{references.bib}',
    ],
  },
} as const;
