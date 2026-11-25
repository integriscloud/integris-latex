# Integris LaTeX — Spécification V1

Nov 13, 2026 · @integris

## Vision et périmètre V1

Integris LaTeX est une plateforme d'édition LaTeX collaborative hébergée par Integris Cloud sur **latex.integriscloud.com**. Elle vise d'abord les étudiants, enseignants et chercheurs d'Afrique de l'Ouest, avec paiement LigdiCash, interface en français et en anglais, et un cycle de soumission étudiant–encadreur qu'Overleaf n'offre pas.

**La V1 contient :** comptes et plans (Gratuit, Standard, Team, Business), projets et modèles, éditeur LaTeX, compilation isolée, collaboration en temps réel, commentaires avec propositions de remplacement, soumissions et validation, tableau de bord d'encadrement (Business), paiement LigdiCash, reçus par e-mail, back-office Integris.

**Hors V1 :** mode hors ligne, IA, suivi des modifications façon Word, droits fins par fichier, éditeur visuel, recharges de quota, WhatsApp, modèles personnels, connexion Google, SSO d'établissement, import Excel, liaison avec les comptes du portail Integris, préproduction.

Ce document fait foi. Toute règle absente ici doit être tranchée et ajoutée avant d'être codée.

## Plans, comptes et membres

Quatre plans. Seuls **Team** et **Business** rattachent d'autres comptes, et seul le titulaire (celui qui paie) peut le faire. Tous les nombres de sièges et tous les quotas sont fixés à l'avance et modifiables dans le back-office sans toucher au code.

|  | Gratuit | Standard | Team | Business |
| --- | --- | --- | --- | --- |
| Usage | Découverte | Individuel | Petite équipe, un gestionnaire | Organisation : admins, groupes, encadrement |
| Sièges | 1 | 1 | 2 à 10 (titulaire inclus) | 10 et plus (titulaire inclus) |
| Prix mensuel | 0 | 2 000 FCFA | 2 500 FCFA/siège | 2 000 FCFA/siège |
| Prix annuel | 0 | 20 000 FCFA | 25 000 FCFA/siège | 20 000 FCFA/siège, dégressif au-delà de 100 sièges |
| Projets | 3 | Illimités | Illimités | Illimités |
| Collaborateurs par projet | 1 | 5 | Illimités | Illimités |
| Durée max d'une compilation | 45 s | 2 min | 4 min | 4 min |
| Compilations par heure | 30 | 120 | 200 | 200 |
| Stockage | 100 Mo | 2 Go | 5 Go/siège | 5 Go/siège |
| Historique des versions | 24 h | 90 jours | Illimité | Illimité |
| Compilation automatique | Non | Oui | Oui | Oui |
| Soumission à un encadreur | Oui | Oui | Oui | Oui |
| Tableau de bord d'encadrement | Non | Non | Non | Oui (30 étudiants suivis max par encadreur) |
| Requêtes IA par jour (V2) | 5 | 50 | 100 | 100 |
| Priorité de compilation | Basse | Normale | Haute | Haute |

Durée de compilation Gratuite portée de 20 s à 45 s le 24 novembre 2026 (révision du plan, motif « premier import d'un mémoire complet ») : un mémoire réaliste de 60 pages avec 20 figures demande 21 s à sa première compilation complète (trois passages) dans le bac à sable, puis 7 s par passage.

Stockage en unités binaires : 1 Mo = 1 048 576 octets, 1 Go = 1 073 741 824 octets. Le taux de la dégressivité Business au-delà de 100 sièges reste à fixer (voir Points ouverts) : aucune remise n'est appliquée d'ici là. « Collaborateurs par projet » ne compte ni le propriétaire ni les Encadrants, mais compte les invitations en attente (voir « Partage »).

**Règles des comptes et des sièges :**

- **Le compte appartient à la personne.** Inscription par téléphone et code OTP par SMS ; e-mail et mot de passe en option. L'e-mail devient obligatoire et vérifié au premier paiement, car les reçus sont envoyés par e-mail uniquement.
- **Le titulaire occupe un siège.** Lui seul ajoute ou retire des membres ; en Business, il peut déléguer à 5 administrateurs au plus.
- **Payer ne donne pas accès aux contenus.** Le titulaire voit les membres et leur consommation, jamais les projets.
- **Invitation** par téléphone ou e-mail ; l'invité reçoit un SMS avec un lien et doit accepter ; le lien crée le compte s'il n'existe pas.
- **Plusieurs organisations** : un compte peut occuper des sièges dans plusieurs Team ou Business ; il bénéficie du meilleur quota.
- **Standard déjà payé** : il est mis en pause et prolongé d'autant tant que la personne occupe un siège ; il reprend quand elle le perd.
- **Retrait d'un membre** : il garde son compte et ses projets et repasse en Gratuit (ou retrouve son Standard en pause). Le siège libéré n'est réattribuable qu'après 30 jours.
- **Quotas par siège**, jamais mis en commun. La consommation est décomptée sur le propriétaire du projet.
- **Dépassement** : action bloquée avec un message clair et une proposition de plan supérieur. Aucune facturation automatique.
- **Fin d'abonnement ou non-paiement** : 7 jours de grâce, puis retour en Gratuit. Rien n'est supprimé ; les projets au-delà des limites du Gratuit passent en lecture seule. Les membres sont prévenus par SMS 3 jours avant.
  - *Lecture seule au-delà des limites* (décision étape 10) : au passage à un plan qui limite les projets, les projets les plus récemment actifs restent modifiables dans la limite du plan, les autres passent en lecture seule ; ce choix est fixé (il ne bouge pas avec l'activité). Le propriétaire peut à tout moment échanger un projet modifiable contre un projet en lecture seule, depuis « Ma consommation » ou la page du projet (« Rendre ce projet modifiable », puis choix du projet qui passe en lecture seule). Mettre un projet modifiable à la corbeille libère une place : le projet en lecture seule le plus récemment actif redevient modifiable ; un passage à un plan supérieur rend tout modifiable. Un projet en lecture seule reste consultable, téléchargeable en ZIP, commentable et partageable avec les rôles Lecteur, Relecteur et Encadrant (le rôle Éditeur est refusé ; les rôles déjà donnés ne changent pas) ; personne ne le compile ; ses soumissions en cours peuvent toujours être validées.
  - *Stockage au-delà de la limite* (décision étape 10) : aucun projet ne passe en lecture seule pour cette raison ; tout ajout d'octets est refusé, tandis que réduire un fichier, supprimer des fichiers et vider la corbeille restent permis.
  - *Collaborateurs au-delà de la limite* (décision étape 10) : les accès existants sont gardés ; les nouvelles invitations comptées sont refusées jusqu'au retour sous la limite.
- **Alertes de consommation** (décision étape 10) : à 80 % et à 100 % des projets, du stockage et des compilations par heure, un bandeau dans l'application (liste des projets, éditeur, « Ma consommation ») et une notification dans l'application, une seule fois par seuil, par quota et par mois. SMS et e-mail : étape 14.
- **Ma consommation** (décision étape 10) : page de l'utilisateur avec son offre effective (meilleur quota de ses sièges et abonnements, et leur origine), chaque ligne de la grille avec la consommation et la limite, les compilations et minutes de compilation du mois, et la liste des projets modifiables et en lecture seule.
- **Tableau de bord du titulaire** : sièges achetés, utilisés et libres ; consommation du mois par membre ; alertes à 80 % et 100 % ; date de renouvellement ; ajout ou retrait de sièges.

## Projets, partage et encadrement

Un projet est un dossier LaTeX complet. On le partage en entier (droits au niveau du projet en V1) ; la soumission sert à cibler les fichiers à relire.

**Projets :**

- **Contenu** : dossiers et fichiers ; fichier principal désigné (`main.tex` par défaut). Types acceptés : `.tex`, `.bib`, `.sty`, `.cls`, `.txt`, `.md`, `.png`, `.jpg`, `.jpeg`, `.pdf`, `.eps`, sans distinction de majuscules. 10 Mo maximum par fichier. Le type réel est vérifié (signature des images et PDF, texte en UTF-8).
- **Création** : projet vide, depuis un modèle, import ZIP (couvre les exports Prism et Overleaf), duplication.
- **Import ZIP** : archive de 50 Mo au plus ; chaque fichier extrait est limité à 10 Mo ; les fichiers refusés (type, taille, contenu) sont ignorés et listés dans un rapport ; le total compte dans le quota de stockage. Protections anti-ZIP piégé : taille totale décompressée de 200 Mo au plus et dans la limite du quota restant, 2 000 fichiers au plus, taux de compression de 100:1 au plus par fichier (vérifié à partir de 1 Mo produit), tailles mesurées pendant l'extraction (jamais celles annoncées dans l'archive), refus des chemins absolus, des « .. », des liens symboliques et des ZIP chiffrés ou imbriqués. Toutes ces limites sont réglables en configuration. Les dossiers vides de l'archive sont conservés.
- **Dossiers et déplacements** (décision du 20 novembre 2026) : boutons « Nouveau fichier » et « Nouveau dossier » dans l'arborescence de l'éditeur et sur la page du projet. On saisit un nom (jamais un chemin) et on choisit « Dans le dossier », prérempli avec le dossier courant : le dossier sélectionné, sinon celui du fichier ouvert, sinon la racine du projet. Un nom de fichier sans extension reçoit `.tex` ; un refus donne sa cause précise (extension non acceptée avec la liste des extensions permises, caractère interdit nommé, nom déjà utilisé dans ce dossier, nom ou chemin trop long). Un nouveau fichier texte s'ouvre aussitôt dans l'éditeur. Chaque dossier a un menu « … » (clavier, appui long sur mobile) : nouveau fichier ici, nouveau dossier ici, téléverser ici, renommer, déplacer vers…, supprimer ; chaque fichier : renommer (l'extension actuelle est gardée si on n'en tape pas), déplacer vers…, supprimer. Un dossier vide est conservé ; un dossier ne disparaît que lorsqu'on le supprime, même après la suppression ou le déplacement de son dernier fichier. Les dossiers conservés comptent avec les fichiers dans la limite de fichiers par projet (2 000, réglable). Un fichier ou un dossier se déplace par glisser-déposer dans l'arborescence ou par l'action « Déplacer vers… » (clavier et mobile) ; seuls le propriétaire et les éditeurs déplacent. Le fichier garde son identité : collaboration en cours, commentaires ancrés, historique et soumissions le suivent ; les brouillons de soumission prennent son nouveau chemin. Un fichier verrouillé par une soumission validée, ou un dossier qui en contient un, ne se déplace pas. Chaque déplacement est écrit dans le journal d'audit (ancien et nouveau chemin) et les autres onglets ouverts sur le projet le voient aussitôt.
- **Téléchargement ZIP** (décision du 20 novembre 2026) : « Télécharger le projet (ZIP) » depuis l'éditeur et la page du projet, pour le propriétaire et les éditeurs (projet en lecture seule compris). L'archive contient tous les fichiers et les dossiers vides ; elle n'est jamais refusée pour sa taille (déjà bornée par le stockage du plan). Elle est produite en flux, sans être chargée en mémoire ni écrite sur disque. Si le projet dépasse une limite de l'import ZIP (archive, taille décompressée, nombre de fichiers), l'avertissement « Ce projet est trop volumineux pour être réimporté en une seule fois » est affiché avant le téléchargement, qui reste possible. Limites : 20 téléchargements par heure et par compte (réglable) et un seul téléchargement à la fois par projet. Les fichiers ouverts dans l'éditeur sont enregistrés juste avant. Chaque téléchargement est écrit dans le journal d'audit.
- **Modèles** : modèles publics publiés par Integris ; modèles officiels ajoutés par un Business, visibles de ses seuls membres.
- **Historique** : version automatique après chaque période d'activité de 10 minutes, versions nommées à la demande, restauration de n'importe quelle version (dans la limite de l'historique du plan).
  - *Version automatique* : prise 10 minutes après la première modification qui suit la version précédente (en activité continue, une version toutes les 10 minutes ; aucune sans modification).
  - *Limite du plan* : selon le plan du propriétaire du projet ; les versions plus anciennes sont masquées et non restaurables, mais conservées (elles réapparaissent après un passage à un plan supérieur). L'historique ne compte pas dans le quota de stockage. Les versions figées des soumissions ne sont pas concernées.
  - *Restauration* : du projet entier (fichiers créés depuis supprimés, fichiers supprimés recréés) ou d'un seul fichier ; l'état actuel est d'abord enregistré comme version ; les fichiers verrouillés par une soumission validée ne changent pas.
  - *Fichiers déplacés* (décision du 20 novembre 2026) : les versions suivent chaque fichier par son identité. La restauration du projet entier remet un fichier déplacé à son ancien emplacement, sans le recréer (ses commentaires et sa collaboration restent), ainsi que les dossiers vides de la version ; la restauration d'un seul fichier remet son contenu là où il se trouve maintenant. Les versions antérieures à cette décision sont rapprochées par chemin.
  - *Droits* : tous les rôles consultent l'historique ; seuls le propriétaire et l'éditeur nomment une version et restaurent.
  - *Hors connexion* (décision étape 7) : les modifications restent dans l'onglet ouvert et sont synchronisées au retour du réseau ; rien n'est stocké dans le navigateur (le mode hors ligne complet reste hors V1).
- **Suppression** : corbeille de 30 jours, puis effacement définitif. Le propriétaire peut restaurer un projet ou l'effacer définitivement depuis la corbeille. Les projets en corbeille comptent dans le stockage, pas dans la limite de projets (la restauration revérifie cette limite). L'effacement conserve la trace des validations (voir « Encadrement ») et le journal des demandes d'impression.

| Rôle sur un projet | Lire | Commenter et proposer | Appliquer une proposition | Modifier | Partager, supprimer |
| --- | --- | --- | --- | --- | --- |
| Propriétaire | Oui | Oui | Oui | Oui | Oui |
| Éditeur | Oui | Oui | Oui | Oui | Non |
| Encadrant | Oui | Oui | Non | Non | Non |
| Relecteur | Oui | Oui | Non | Non | Non |
| Lecteur | Oui | Non | Non | Non | Non |

L'Encadrant valide en plus les soumissions et fixe les échéances (étape 9). Le Lecteur lit seulement : ni commentaire, ni réponse, ni proposition.

**Partage** : invitation par téléphone ou e-mail avec un rôle (Éditeur, Encadrant, Relecteur, Lecteur), depuis l'éditeur et la page du projet ; seul le propriétaire partage, change un rôle ou retire un accès.

- *Invitation* (décision étape 8) : toujours une invitation à accepter, y compris pour un compte existant. L'invité reçoit un SMS (numéro) ou un e-mail (adresse) avec un lien valable 14 jours ; le lien crée le compte s'il n'existe pas ; l'accès est donné à l'acceptation. Le propriétaire peut annuler une invitation en attente.
- *Message facultatif* : 280 caractères au plus, affiché dans l'e-mail et sur la page d'invitation, jamais dans le SMS.
- *Limite « Collaborateurs par projet »* (grille des plans) : appliquée selon le plan du propriétaire, lue dans la table des plans. Les invitations en attente comptent ; le propriétaire et les Encadrants ne comptent pas (la soumission à un encadreur est permise dans tous les plans, Gratuit compris). Au-delà : action bloquée avec un message clair et une proposition de plan supérieur.

**Lien public** (décision étape 8) : désactivé par défaut, créé par le propriétaire, sans compte pour le visiteur. Par défaut, il ne donne que le dernier PDF compilé avec succès ; à la création, une case « Inclure les fichiers source (lecture seule) », décochée par défaut, ajoute les sources. Jamais de commentaires, d'historique ni de compilation. Jeton long et aléatoire, expiration facultative, révocation immédiate, pages en `noindex`. Chaque création, ouverture et révocation est écrite dans le journal d'audit.

**Commentaires** : ancrés sur une sélection de texte, avec réponses et résolution ; l'ancrage suit le texte quand il change autour (collaboration en temps réel). Un commentaire peut contenir une **proposition de remplacement** que le propriétaire ou un éditeur applique en un clic ou refuse.

**Encadrement :**

- **Lien encadreur–étudiant** : dans un Business, l'administrateur affecte les encadreurs, ou l'étudiant invite son enseignant qui accepte. Hors Business, l'étudiant partage son projet en relecteur avec n'importe quel compte.
- **Soumission** : l'étudiant choisit les fichiers, ajoute un titre facultatif (120 caractères au plus, par exemple « Chapitre 2 — Méthodologie », affiché dans les listes et le tableau de l'encadrant), un message et une date limite facultative ; la plateforme fige une version à l'envoi. Plusieurs relecteurs possibles (co-encadrement).
  - *Qui* (décision étape 9) : le propriétaire et les éditeurs préparent un brouillon et l'envoient. Les relecteurs sont choisis parmi les membres Encadrant et Relecteur du projet (au moins un, qui a encore accès au projet à l'envoi). Tous les rôles du projet voient ses soumissions.
  - *Version figée et PDF* : à chaque envoi, tout le projet est figé comme version (il faut le fichier principal et les fichiers inclus pour compiler) ; les fichiers choisis sont ceux qu'on relit, qu'on verrouille et dont on garde l'empreinte SHA-256. Cette version est compilée seule (sans le cache du projet) pour produire son propre PDF : l'encadrant relit toujours le PDF de la version soumise, jamais le dernier PDF du projet. La soumission part quand ce PDF est prêt ; sans PDF, l'envoi est refusé et la soumission garde son statut (brouillon, ou retours envoyés) avec les erreurs. Les avertissements et les erreurs TeX non bloquantes qui laissent un PDF sont acceptés.
  - *Limites* : la compilation d'une soumission suit la durée maximale du plan du propriétaire ; elle est décomptée sur le propriétaire (statistiques) mais n'est jamais bloquée par la limite de compilations par heure, pour qu'un étudiant ne soit pas empêché de soumettre avant une date limite. Les envois sont limités à 3 par heure et par projet, et à 10 compilations de soumission par heure et par compte (le propriétaire, sur qui la compilation est décomptée), tous projets confondus ; cette seconde limite est réglable en configuration, et l'envoi refusé l'indique clairement avec le délai d'attente.
  - *Versions successives* : après des retours, l'étudiant envoie une version corrigée de la même soumission (v1, v2…) ; chacune garde sa version figée et son PDF.
- **Statuts** : brouillon → soumis → en relecture → retours envoyés → corrigé → validé.
  - *Transitions* (décision étape 9) : soumis à l'envoi de v1 ; en relecture à la première ouverture par un relecteur ; retours envoyés par un relecteur (Encadrant ou Relecteur) ; corrigé à l'envoi d'une nouvelle version, puis en relecture à l'ouverture ; validé par un Encadrant relecteur de la soumission. L'encadrant peut fixer ou changer la date limite après l'envoi, jusqu'à la validation. Chaque envoi, changement de statut, validation, déverrouillage et changement de date limite est écrit dans le journal d'audit et forme le fil de la soumission.
- **Validation** : seul un encadreur valide ; elle verrouille les fichiers soumis, que l'encadreur peut déverrouiller.
  - *Fichier déplacé après l'envoi* (décision du 20 novembre 2026) : la soumission suit le fichier par son identité ; à la validation, le contenu validé est remis dans ce fichier, à son nouvel emplacement, qui est verrouillé. La trace de validation garde les chemins et empreintes envoyés.
  - *Version validée* (décision étape 9) : l'Encadrant valide la dernière version, celle qu'il a relue. Si des fichiers soumis ont changé depuis l'envoi, il en est averti (« vous validez la version soumise ») ; à la validation, l'état actuel est enregistré comme version nommée « Avant validation », puis les fichiers soumis sont remis dans leur état validé et verrouillés (aucune modification ni restauration, côté API et côté collaboration), et l'étudiant en est informé.
  - *Projet en lecture seule* (décision étape 9) : la validation reste permise sur un projet en lecture seule (au-delà des limites du plan) ; seul le quota de stockage est vérifié quand des fichiers soumis sont remis en place.
  - *Déverrouillage* : par un Encadrant relecteur de la soumission ; les fichiers redeviennent modifiables, la soumission reste validée et close (plus de nouvelle version), et sa version figée, son PDF et la trace de validation restent intacts.
- **Trace des validations** : chaque validation laisse une trace conservée même après l'effacement du projet. Elle contient uniquement des métadonnées : qui a validé, quand, quelle soumission, la liste des fichiers soumis avec leur empreinte SHA-256 ; aucun contenu de fichier ni PDF. Elle ne peut pas être modifiée.
- **Comparaison** : « ce qui a changé depuis ma dernière relecture », différences ligne à ligne entre deux versions envoyées d'une soumission (par défaut, la dernière et la précédente), sur les fichiers soumis ; dans une ligne modifiée, les mots changés sont surlignés.
- **Tableau de bord d'encadrement (Business)** : une ligne par étudiant suivi, avec projet, soumissions, statut, date limite et dernière activité, triable par urgence.
- **Administrateur Business** : gère groupes (UFR, département, promotion) et affectations, impose les modèles officiels, voit des statistiques d'activité mais jamais le contenu des projets.
- **Fin d'encadrement** : réaffectation par l'administrateur ; l'ancien encadreur perd l'accès, ses commentaires restent. Les accès d'encadrement peuvent expirer à une date fixée par l'organisation.

**Notifications** : dans l'application pour tout ; SMS pour soumission reçue, retours envoyés, chapitre validé et échéance dans 2 jours ; e-mail en option. WhatsApp en V2.

### Décisions issues du design (18 novembre 2026)

- **Plusieurs espaces par personne** : espace personnel et un espace par organisation, avec un rôle (étudiant, enseignant, administrateur). Écran « Choisir son espace » après connexion, sauté s'il n'y en a qu'un ; changement depuis le menu latéral sans reconnexion.
- **Rattachement à confirmer** : dans un Business, un enseignant qui se déclare membre de l'établissement reste en attente jusqu'à la confirmation d'un administrateur. Hors Business, l'enseignant est un compte normal.
- **Import d'utilisateurs** : un Business invite ses membres en masse par fichier CSV (Excel en V2), avec un rapport des lignes en erreur. Chaque ligne importée consomme un siège.
- **Rôle « Encadrant »** : cinquième rôle de projet, qui peut commenter, proposer, valider les soumissions et fixer les échéances. Le Relecteur commente et propose des remplacements (décision étape 8) ; le Lecteur lit seulement (la maquette de partage, qui le montre « lit et commente », ne fait pas foi).
- **Classes et filières** : nom affiché des groupes d'un Business.
- **Hors V1** : SSO d'établissement, import Excel.

### Organisations et encadrement (décisions étape 12, 20 novembre 2026)

- **Siège réservé dès l'invitation** : une invitation à une organisation (individuelle ou ligne d'import CSV) réserve un siège libre à l'envoi ; sans siège libre, elle est refusée avec une proposition d'ajouter des sièges. Le siège réservé est rendu aussitôt si l'invitation est refusée, expire (14 jours) ou est annulée : n'ayant jamais été occupé, il n'attend pas 30 jours. Seul un siège réellement occupé puis libéré attend 30 jours. Le nombre de sièges d'un renouvellement ne descend pas sous les sièges occupés et réservés.
- **Invitation à une organisation** : par téléphone ou e-mail, avec le profil Étudiant ou Enseignant (Business ; un membre Team n'a pas de profil) et, en Business, une classe ou filière facultative ; même acceptation que le partage (compte du numéro ou de l'adresse vérifiée, lien qui crée le compte, valable 14 jours, annulable).
- **Rattachement d'un enseignant** : chaque Business a un code d'établissement, affiché au titulaire et aux administrateurs, qu'ils peuvent régénérer. Un enseignant connecté le saisit (« Rejoindre un établissement », écran « Choisir son espace ») : sa demande reste en attente, sans siège ni espace, jusqu'à ce qu'un administrateur la confirme (un siège libre est alors pris ; sans siège libre, la confirmation est refusée) ou la refuse (il peut redemander). Saisies limitées par compte.
- **Administrateurs** : seul le titulaire nomme ou retire un administrateur Business, parmi les membres actifs, dans la limite du plan (5). Le titulaire et les administrateurs invitent, importent, confirment, retirent les membres (un administrateur ne retire ni le titulaire ni un autre administrateur), changent le profil et la classe des membres, gèrent les classes et filières et les affectations. Seul le titulaire paie (sièges, renouvellement).
- **Droits sur les rôles et les profils** (décision du 20 novembre 2026) : seul le titulaire change le profil ou la classe du titulaire ou d'un administrateur ; un administrateur ne change que ceux des membres simples. Personne n'élève son propre rôle (étudiant vers enseignant ou administrateur, enseignant vers administrateur) : le profil d'enseignant passe toujours par un rattachement à confirmer, le rôle d'administrateur uniquement par le titulaire. Exception : le titulaire peut se donner lui-même le profil d'enseignant. La demande d'un administrateur n'est confirmée que par le titulaire, et jamais une demande par son propre auteur.
- **Étudiant qui devient enseignant** (décision du 20 novembre 2026) : un étudiant déjà membre saisit le code d'établissement ; sa demande apparaît dans « Rattachements à confirmer ». Il reste étudiant (même siège, aucun siège de plus) jusqu'à la confirmation d'un administrateur ; ses encadrements d'étudiant prennent alors fin. Un refus le laisse étudiant.
- **Choisir sa propre classe** (décision du 20 novembre 2026) : un membre ne change sa propre classe ou filière que si un administrateur l'a autorisé, par le réglage d'organisation « Les membres choisissent eux-mêmes leur classe ou filière » (désactivé par défaut, journalisé) ; sinon, il ne peut rien changer.
- **Quitter une organisation** : tout membre sauf le titulaire peut la quitter ; mêmes effets qu'un retrait : siège libéré (réattribuable après 30 jours), retour au Gratuit ou au Standard en pause, encadrements de cette organisation terminés, journal d'audit.
- **Consommation des membres** : le titulaire et les administrateurs voient pour chaque membre le nombre de projets, le stockage, les compilations et minutes de compilation du mois, jamais les noms ni le contenu des projets.
- **Classes et filières** : groupes imbriqués (UFR, département, promotion) ; un membre appartient au plus à une classe ou filière ; un groupe ne se supprime que vide (ni membre ni sous-groupe).
- **Import CSV** : UTF-8, séparateur « ; » ou « , », ligne d'en-tête avec les colonnes `nom`, `telephone`, `email`, `profil` (etudiant ou enseignant), `classe` (facultative, nom exact d'une classe existante) ; 1 Mo et 2 000 lignes au plus. Chaque ligne valide devient une invitation (par téléphone s'il est donné, sinon par e-mail) qui réserve un siège ; les autres sont listées dans le rapport avec leur cause (contact invalide, doublon, déjà membre ou invité, profil ou classe inconnus, plus de siège libre). Un enseignant importé est rattaché sans confirmation.
- **Projets et espaces** : un projet appartient à la personne, pas à un espace. L'espace change le menu et l'accueil : administration de l'organisation (titulaire, administrateurs), tableau d'encadrement (enseignants), encadreurs (étudiants). Les quotas ne dépendent pas de l'espace (meilleur quota).
- **Lien encadreur–étudiant (Business)** : entre un enseignant et un étudiant actifs de la même organisation. L'administrateur affecte (lien actif aussitôt), ou l'étudiant choisit un enseignant de l'organisation qui accepte ou refuse. 30 étudiants au plus par encadreur et par organisation (limite lue dans le plan, liens en attente compris). Le lien seul ne donne accès à aucun projet : l'étudiant ouvre les projets de son choix à son encadreur (rôle Encadrant, sans invitation, non compté dans les collaborateurs) ; le tableau d'encadrement liste ces projets.
- **Fin d'encadrement** : l'administrateur termine ou réaffecte un lien ; il peut fixer une date de fin, à laquelle le lien se termine seul. Le retrait ou le départ de l'étudiant ou de l'encadreur termine aussi ses liens. À la fin, les accès Encadrant donnés par ce lien sont retirés ; les commentaires restent.
- **Tableau d'encadrement** : une ligne par projet ouvert par un étudiant suivi (étudiant, classe, projet, dernière soumission et son statut, date limite, dernière activité), triée par urgence : date limite dépassée, puis soumissions à relire, puis date limite la plus proche, puis activité la plus ancienne.

### Devoirs et secrétariat (V1, plan Business)

Un enseignant rédige un sujet d'examen en LaTeX et l'envoie au secrétariat pour impression. Le sujet reste confidentiel jusqu'à une date fixée par l'enseignant, et chaque accès est journalisé.

- **Disponibilité** : réservé aux organisations Business. Nouveau profil de membre **Secrétariat**, rattaché à une ou plusieurs classes et filières (UFR, département). Un secrétariat ne voit que les demandes de ses groupes.
- **Devoir** : type de projet à part (« Mes devoirs ») avec trois onglets : sujet, corrigé, barème. Le corrigé et le barème restent dans le projet de l'enseignant et ne sont jamais transmis.
- **Demande d'impression** : le PDF compilé du sujet est figé à l'envoi, avec la classe, le nombre de copies et la réserve, le format (recto, recto-verso, agrafé), la date de mise à disposition et la date de l'épreuve.
- **Statuts** : programmé (verrouillé) → prêt (date atteinte) → ouvert → imprimé (nombre confirmé) → remis (à qui) ; ou annulé.
- **Verrouillage** : le serveur refuse toute ouverture avant la date de mise à disposition, quel que soit l'utilisateur, administrateurs compris.
- **Modification** : avant ouverture, l'enseignant peut modifier ou annuler la demande ; un nouvel envoi remplace l'ancien. Après ouverture, il doit annuler et refaire une demande.
- **Aperçu** : filigrane nominatif (nom du secrétariat, service, date et heure) généré côté serveur.
- **Fichier à imprimer** : sans filigrane, téléchargeable seulement depuis l'écran d'impression, par un lien à usage unique valable 10 minutes.
- **Journal d'accès** : chaque envoi, modification, ouverture, téléchargement, confirmation d'impression et remise est enregistré (qui, quand, adresse IP), sans possibilité de modification. Visible par l'enseignant, le secrétariat concerné et les administrateurs.
- **Stockage** : les sujets sont dans un espace de stockage séparé, accessible uniquement par l'API, jamais par lien public.
- **Notifications** : le secrétariat est averti quand une demande devient prête ; l'enseignant est averti par SMS à l'impression et à la remise.
- **Écrans** : enseignant (mes devoirs, rédiger un devoir, envoyer au secrétariat) ; secrétariat (file d'impression, ouvrir et imprimer, historique, journal d'accès).

### Devoirs et secrétariat (décisions étape 13, 21 novembre 2026)

- **Devoir** : projet de type devoir avec trois fichiers fixes, `sujet.tex`, `corrige.tex` et `bareme.tex`, qui ne se renomment, ne se déplacent ni ne se suppriment ; les onglets Sujet, Corrigé et Barème de l'éditeur ouvrent la partie et en font le fichier compilé. Les devoirs ont leur liste (« Mes devoirs ») et n'apparaissent pas dans « Mes projets ». Seul un enseignant confirmé d'un Business dont l'abonnement est en cours crée un devoir ; la copie d'un devoir reste un devoir.
- **Co-éditeurs** : rôle Éditeur seulement, donné sans invitation par le propriétaire à des enseignants confirmés d'un Business où il est lui-même enseignant ; ils rédigent le sujet, le corrigé et le barème, mais ne téléchargent pas le projet (ZIP) et n'envoient, ne modifient ni n'annulent aucune demande. Un devoir n'a ni autre rôle, ni lien public, ni soumission, ni encadrement. Chaque ajout ou retrait écrit le journal d'audit et le journal du devoir. Un co-éditeur perd l'accès dès que lui ou le propriétaire n'est plus enseignant d'une organisation commune (profil changé, retrait, départ).
- **Envoi** : seul le propriétaire envoie. Le projet est figé comme version (gardée quelle que soit la limite d'historique du plan) et le sujet est compilé seul : le corrigé et le barème ne sont pas transmis à la compilation (un sujet qui les inclut ne compile pas). Sans PDF, rien n'est envoyé et les erreurs sont affichées. La classe doit être servie par un secrétariat ; la date de mise à disposition précède celle de l'épreuve, qui est à venir. Un envoi à la fois par devoir, 10 envois par heure et par enseignant. La demande est « programmée », ou « prête » si sa date est déjà passée.
- **Modification et remplacement** : avant ouverture, le titre, la classe (dans la même organisation), les exemplaires, la réserve, le format et les dates se modifient ; une date repoussée verrouille de nouveau la demande. Un nouvel envoi qui remplace une demande non ouverte l'annule (« remplacée »). Après ouverture, l'annulation reste possible jusqu'à la remise.
- **Accès au sujet** : avant la date de mise à disposition, personne ne l'ouvre (API et domaine des fichiers). Après, l'aperçu filigrané est donné au secrétariat de la classe, à l'enseignant qui l'a envoyé tant qu'il reste enseignant de l'établissement, et aux co-éditeurs ; le titulaire et les administrateurs voient la demande et son journal, jamais le sujet. Le fichier d'impression sans filigrane n'est donné qu'au secrétariat, après ouverture (statut ouvert ou imprimé, une réimpression reste possible), par un lien lié à la personne, valable 10 minutes et utilisable une fois.
- **Filigrane** : « CONFIDENTIEL · nom · Secrétariat et groupes servis (ou Auteur · organisation) · date et heure d'ouverture », en diagonale et en pied de chaque page, dans le fuseau `PRINT_TIME_ZONE` (Africa/Ouagadougou par défaut), généré à chaque ouverture.
- **Secrétariat** : profil donné à l'invitation individuelle ou par changement de profil, avec au moins une classe ou filière ; il sert ces groupes et tous leurs sous-groupes. Personne ne se donne ce profil. Le titulaire et les administrateurs ne l'ont jamais : le profil Secrétariat est refusé à un administrateur, et le rôle d'administrateur à un secrétariat (décision du 21 novembre 2026). Un groupe servi par un secrétariat ou utilisé par une demande ne se supprime pas. L'import CSV reste limité aux profils étudiant et enseignant.
- **Impression et remise** : le nombre imprimé se confirme après ouverture ; la remise (« Remis à », 120 caractères) suit l'impression.
- **Journal** : envoi, modification, annulation, ouverture (aperçus des auteurs compris), téléchargement du fichier d'impression, impression, remise, ajout et retrait de co-éditeur, avec qui, quand et l'adresse IP. Visible par l'enseignant et les co-éditeurs (journal du devoir), par le secrétariat (ses demandes) et par le titulaire et les administrateurs (toute l'organisation). L'effacement d'un devoir garde ses demandes, leurs sujets figés et leur journal.
- **Enseignant qui part** (décision du 21 novembre 2026) : un enseignant qui quitte l'établissement, en est retiré ou perd le profil Enseignant n'a plus l'aperçu de ses anciens envois et ne peut plus les modifier ni les annuler ; le secrétariat les traite toujours. Il garde son devoir (son projet) et son journal.
- **Fin du Business** : plus de nouveau devoir ni d'envoi ; les demandes déjà envoyées restent ouvrables, imprimables et remises.
- **Notifications** : le secrétariat est averti dans l'application quand une demande devient prête ; l'enseignant reçoit à l'impression et à la remise une notification dans l'application et un SMS, enregistré à l'étape 13 et envoyé à l'étape 14.
- **Stockage** : sujets figés dans le bucket privé `exam-papers`, accessible à la seule clé de l'API. Le PDF compilé ne passe par `compile-output` (seul bucket écrit par les serveurs de compilation) que le temps d'y être copié, puis il y est effacé.
- **Modèles officiels** : le titulaire et les administrateurs d'un Business ajoutent une archive ZIP (mêmes contrôles que l'import d'un projet), qui reste un brouillon jusqu'à sa publication ; publié, le modèle n'est proposé qu'aux membres actifs de l'organisation. La suppression d'un modèle ne touche pas les projets créés à partir de lui. Chaque ajout, publication, modification et suppression est écrit dans le journal d'audit. « Imposer les modèles officiels » signifie les proposer : aucun membre n'est obligé de les utiliser en V1.

## Éditeur et compilation

L'éditeur occupe trois zones redimensionnables (arborescence, code, PDF), plus un panneau de commentaires et de soumissions. La compilation tourne toujours sur les serveurs de compilation, jamais sur le serveur Application.

**Éditeur (V1) :**

- coloration syntaxique, autocomplétion des commandes et des environnements ;
- autocomplétion de `\ref` et `\cite` à partir des étiquettes et du `.bib` du projet ;
- plan du document, repli des sections ;
- arborescence : nouveau fichier, nouveau dossier, déplacement par glisser-déposer ou « Déplacer vers… » (voir « Projets ») ;
- compteur de mots (décision du 20 novembre 2026), dans le menu Réglages de l'éditeur, pour tous les rôles : texte rédigé, titres et légendes entre `\begin{document}` et `\end{document}` du fichier principal, en suivant `\input` et `\include` (chaque fichier lu une fois). Sont exclus les commandes LaTeX et leurs options, les commentaires, le préambule, les formules (comptées à part), les références (`\label`, `\ref`, `\cite`…) et les chemins ; les fichiers inclus introuvables sont signalés. Calculé dans le navigateur à l'ouverture du menu ;
- téléchargement du projet (ZIP), pour le propriétaire et les éditeurs (voir « Projets ») ;
- recherche et remplacement dans un fichier et dans tout le projet ;
- correcteur orthographique du navigateur : dans le code, option « Correcteur orthographique » du menu Réglages de l'éditeur, désactivée par défaut (il soulignerait les commandes LaTeX) et mémorisée sur le compte de l'utilisateur ; toujours actif dans les commentaires et les champs de texte ;
- raccourcis : gras, italique, commentaire, compiler (Ctrl+S ou Ctrl+Entrée) ;
- navigation SyncTeX dans les deux sens (double-clic dans le PDF, bouton depuis le code) ;
- visionneuse PDF.js : zoom, pages, téléchargement ; PDF servi par lien signé de 15 minutes, renouvelé automatiquement ;
- sur mobile : lecture du PDF, commentaires, compilation et soumissions complètes ; édition du code possible mais non optimisée.

**Compilation :**

| Paramètre | Règle V1 |
| --- | --- |
| Moteurs | pdfLaTeX (défaut), XeLaTeX, LuaLaTeX, au choix par projet |
| Distribution | TeX Live complet, une version, mise à jour une fois par an |
| Bibliographie | BibTeX et Biber pris en charge automatiquement par latexmk |
| Commandes système | Mode restreint de TeX Live seulement ; shell-escape complet interdit (pas de `minted`) |
| Déclenchement | Manuel ; automatique après 2 s sans frappe pour les plans payants |
| Cache | Fichiers intermédiaires (`.aux`, `.bbl`, `.toc`…) conservés dans MinIO et restaurés |
| File d'attente | Priorité Team et Business, puis Standard, puis Gratuit ; position affichée |
| Limites | Durée max et compilations par heure selon le plan ; CPU, mémoire, processus et taille de sortie identiques pour tous les plans, réglables dans la configuration du worker (2 CPU, 2 Gio de mémoire sans swap, 128 processus, dossier de travail de 1 Gio sources comprises, PDF de 200 Mo au plus) |
| Droits | Seuls le propriétaire et l'éditeur lancent une compilation (décomptée sur le propriétaire) ; les autres rôles voient le dernier PDF. Un projet en lecture seule n'est plus compilé, son dernier PDF reste visible |
| PDF servi | Depuis le domaine des fichiers (`latex-files.integriscloud.com`, `test-latex-files.integriscloud.com` sur latex-dev), jamais depuis l'origine de l'application |
| Erreurs | 1 à 3 premières erreurs traduites (dictionnaire d'environ 50 erreurs courantes, en français et en anglais), cliquables vers la ligne ; journal brut accessible |

## Paiement et facturation

Tout paiement passe par la plateforme, via LigdiCash, sur le compte marchand d'Integris Cloud. Aucun virement hors plateforme, aucune activation manuelle : un paiement confirmé active immédiatement l'offre.

- **Entité qui facture** : Integris Cloud, avec ses mentions légales (RCCM, IFU) sur les reçus.
- **Comptes** : séparés du portail Integris en V1 ; liaison en V2.
- **Moyens de paiement** : ceux de LigdiCash, comme sur les autres projets Integris.
- **Devise** : FCFA (XOF) uniquement. Prix affichés TTC.
- **Calcul automatique du prix** : la plateforme calcule tout, pour tous les plans : prix par siège, durée, dégressivité Business au-delà de 100 sièges, prorata, codes promo.
- **Activation** : uniquement après vérification du paiement auprès de l'API LigdiCash, jamais sur la seule notification reçue.
- **Renouvellement** : pas de prélèvement automatique. Rappels par SMS 5 jours et 1 jour avant l'échéance, avec un lien de paiement direct ; 7 jours de grâce ensuite. L'annuel est mis en avant.
- **Plan supérieur** : immédiat, les jours restants de l'ancien plan sont déduits du prix. **Plan inférieur** : à la fin de la période payée.
- **Ajout de sièges** : payé au prorata jusqu'à la prochaine échéance, puis tous les sièges sont renouvelés ensemble.
- **Dépassement de quota** : blocage et proposition de plan supérieur ; recharges en V2.
- **Reçus** : PDF automatique à chaque paiement, envoyé par e-mail uniquement, numérotation continue. Taux de TVA et obligation éventuelle de facture certifiée à confirmer par le comptable d'Integris.
  - *TVA* (décision étape 11) : taux réglable en configuration (`VAT_RATE_PERCENT`, 0 par défaut). Les prix de la table Plan restent TTC. Chaque reçu affiche toujours le montant HT, une ligne dédiée « TVA (x %) » (« TVA (0 %) : 0 FCFA » tant que le taux est 0) et le total TTC payé ; le taux est conservé avec chaque paiement, de sorte qu'un changement de taux ne demande aucune modification de code et ne modifie pas les reçus déjà émis.
  - *Mentions légales* (décision étape 11) : raison sociale, RCCM, IFU et adresse d'Integris Cloud sont en configuration ; « à compléter » sur les reçus en développement ; l'API refuse de démarrer en production si l'une d'elles est vide (voir Points ouverts).
- **Remboursement** : aucun, sauf erreur ou doublon ; les doublons sont détectés et remboursés ou convertis en crédit.
- **Business en libre-service** : formulaire avec nom de l'organisation, IFU facultatif, nombre de sièges, durée et code promo ; prix calculé en direct ; paiement LigdiCash ; activation immédiate.
- **Essais et promotions** : 14 jours de Standard sans paiement ; 30 jours de Business pour une université pilote (activé depuis le back-office) ; codes promo en pourcentage avec date de fin et nombre d'utilisations.
  - *Essai Standard* (décision étape 11) : une seule fois par compte, jamais après un Standard payé. Pas de grâce : à la fin de l'essai, retour direct en Gratuit, avec un rappel 3 jours avant. Payer pendant l'essai fait commencer la période payée à la fin de l'essai.
  - *Codes promo* (décision étape 11) : sur un nouvel abonnement ou un passage à un plan supérieur seulement (pas sur les renouvellements ni les sièges ajoutés), un même code une seule fois par compte.
- **Standard et siège Team ou Business** (décision étape 11) : le Standard payé est mis en pause et prolongé d'autant, sans crédit. Le prorata ne joue qu'à l'intérieur d'un même abonnement (mensuel vers annuel, Team vers Business, sièges ajoutés).
- **Doublons** (décision étape 11) : un paiement vérifié en double (même commande, ou changement déjà appliqué) est marqué « crédité », a son reçu, et son montant s'ajoute au solde de crédit du payeur, déduit automatiquement de son paiement suivant. Le payeur est prévenu aussitôt (application et e-mail) du montant crédité et du moyen d'obtenir un remboursement (adresse e-mail de facturation, en citant le numéro du reçu). Le solde de crédit est visible dans « Ma consommation » et sur la page de paiement. Chaque crédit est journalisé. Le remboursement se décide au back-office (étape 14).
- **Montant nul ou faible** (décision étape 11) : si le crédit ou un code promo couvre tout le prix, l'offre est activée aussitôt sans LigdiCash, avec un paiement de 0 FCFA, son reçu et son journal. Un montant minimum de transaction LigdiCash est réglable (100 FCFA par défaut) : si le reste à payer est inférieur à ce minimum, le minimum est payé et la différence s'ajoute au solde de crédit, avec une explication sur la page de paiement et sur le reçu.
- **Choix de l'étape 11** (confirmés le 20 novembre 2026) : renouvellement payé pendant la grâce à partir de l'ancienne échéance (après retour en Gratuit, nouvel abonnement au paiement) ; prorata au jour près, crédit arrondi au FCFA supérieur et prix des sièges ajoutés au FCFA inférieur ; plan inférieur choisi au renouvellement et appliqué à l'échéance ; rappels par SMS et dans l'application.

**Back-office Integris (super-administrateur)** : plans, prix et quotas modifiables sans code ; utilisateurs et organisations ; paiements et remboursements ; essais Business ; codes promo ; modèles publics ; statistiques (inscrits, payants, revenus, compilations).

### Back-office et notifications (décisions étape 14, 21 novembre 2026)

- **Super-administrateur** : rôle donné ou retiré uniquement par un script en ligne de commande sur le serveur (jamais depuis l'interface ni l'API), écrit dans le journal d'audit. Le back-office (`/admin`) vérifie le rôle en base à chaque requête. Toute action qui modifie quelque chose (plans, crédits, remboursements, essais, codes promo, modèles publics) demande une réauthentification par code SMS, valable 5 minutes (réglable), distincte de celle du compte ; consulter n'en demande pas. Chaque action du back-office, consultations comprises, est écrite dans le journal d'audit (qui, quoi, adresse IP). Le back-office ne donne jamais accès au contenu des projets (ni noms de projets, ni fichiers, ni PDF) ni aux sujets d'examen : seulement des comptes, des nombres et des montants.
- **Plans, prix et quotas** : chaque modification crée une version du plan, conservée sans possibilité de modification (qui, quand, motif obligatoire, valeurs). Les quatre plans sont fixes (ni création ni suppression). *Prix* (prix mensuel et annuel, sièges minimum et maximum, durée d'essai) : ils ne valent que pour les nouvelles périodes payées (nouvel abonnement, renouvellement, plan supérieur) ; une période déjà payée, y compris un plan inférieur payé d'avance, garde son prix ; les sièges ajoutés en cours de période sont payés au prix de la période en cours. Chaque période payée (et chaque essai) fige la version du plan. *Quotas* (toutes les autres lignes de la grille) : une hausse s'applique tout de suite à tous les détenteurs du plan ; une baisse n'atteint un abonné qu'à sa prochaine période payée (il garde, quota par quota, le meilleur de la version figée et de la version actuelle). Pour le Gratuit, une baisse s'applique tout de suite, avec les règles de lecture seule de l'étape 10 ; rien n'est supprimé.
- **Utilisateurs et organisations** : recherche (nom, téléphone, e-mail, nom d'organisation) et fiche en consultation : plans et sièges, abonnements, paiements, solde de crédit, nombre de projets et stockage utilisé, membres et sièges d'une organisation. Pas d'action sur les comptes en V1 (la désactivation reste à trancher).
- **Crédits et remboursements manuels** : le super-administrateur ajoute un crédit (montant entier en FCFA, motif obligatoire), déduit automatiquement du paiement suivant comme les autres crédits. Un remboursement retire du solde de crédit le montant rendu hors plateforme (LigdiCash, Mobile Money), dans la limite du solde, avec un motif et la référence du versement ; s'il couvre un paiement « crédité » (doublon), ce paiement passe « remboursé ». Un paiement appliqué à un abonnement n'est pas annulé : en cas d'erreur, il est d'abord converti en crédit par un crédit manuel. Le payeur est prévenu (application et e-mail).
- **Essai Business de 30 jours (université pilote)** : le super-administrateur choisit le compte titulaire, le nom de l'organisation et le nombre de sièges (10 par défaut, au moins le minimum du plan) ; une seule fois par organisation et par titulaire. L'organisation fonctionne comme un Business payé. Rappels 7 jours et 3 jours avant la fin au titulaire et aux administrateurs. Pas de grâce : à la fin, retour au Gratuit sans rien supprimer (règles de lecture seule de l'étape 10 ; organisation, membres, classes et filières et demandes d'impression déjà envoyées conservés). Payer pendant l'essai fait commencer la période payée à la fin de l'essai. Le super-administrateur peut prolonger l'essai (par exemple en attente d'un bon de commande), jusqu'à 60 jours au total, avec un motif obligatoire.
- **Codes promo** : code de 3 à 32 caractères (lettres, chiffres, tirets, en majuscules), pourcentage de 1 à 100, plans concernés, date de fin et nombre d'utilisations facultatifs. Pourcentage et plans ne changent plus après la première utilisation ; la date de fin et le nombre d'utilisations (jamais sous le nombre déjà utilisé) restent modifiables ; un code se désactive mais ne se supprime pas.
- **Modèles publics** : archive ZIP (mêmes contrôles que l'import d'un projet), brouillon jusqu'à la publication, modifiable (nom, description, catégorie, établissement), dépubliable et supprimable sans toucher aux projets créés à partir de lui.
- **Statistiques** (12 derniers mois, par mois, et totaux) : inscrits (comptes créés), payants (comptes avec un abonnement personnel payé en cours, organisations avec un abonnement payé en cours ; essais exclus), revenus (paiements vérifiés en FCFA, moins les remboursements), compilations (nombre et minutes).
- **Notifications** : chaque notification est d'abord écrite dans l'application (centre de notifications, compteur de non-lues, « tout marquer comme lu »). Les SMS et e-mails partent par une file d'envoi avec nouvelles tentatives, sans doublon, et au plus 10 SMS par utilisateur et par jour (réglable) : au-delà, seule la notification dans l'application reste. Les codes de connexion et les invitations restent envoyés immédiatement. Les SMS sont courts, en français ou en anglais selon la langue du compte, sans donnée confidentielle (ni titre de projet ou de sujet, ni nom de fichier, ni montant) : un lien vers l'application suffit. *SMS* (non désactivables) : soumission reçue (aux relecteurs), retours envoyés et chapitre validé (à l'auteur), échéance dans 2 jours (à l'auteur et aux Encadrants relecteurs), rappels de renouvellement, de grâce et d'essai (dont l'essai Business), membres prévenus 3 jours avant la fin de la grâce, sujet imprimé et remis (à l'enseignant). *E-mail* : désactivé par défaut, activable par l'utilisateur par catégorie (encadrement, paiement, quotas, organisation, impression) dans « Mon compte » ; les e-mails déjà obligatoires (reçus, crédit d'un doublon, vérification d'adresse) restent envoyés. Alertes de quota et demande prête au secrétariat : application, et e-mail si choisi ; pas de SMS. Expéditeur SMS : API sms.ligdicash.io (identifiants en configuration) ; e-mail par le SMTP d'Integris. Facultatifs en développement (SMS et e-mails écrits dans les journaux) ; en production, l'API refuse de démarrer si `SMTP_HOST`, `SMTP_FROM` ou les identifiants sms.ligdicash.io manquent, comme pour les mentions légales.

## Technique, sécurité et déploiement

Monorepo TypeScript, quatre serveurs Debian, déploiement Docker. Le code et les commentaires sont en anglais ; l'interface est en français et en anglais dès la V1 (next-intl).

| Élément | Choix |
| --- | --- |
| Monorepo | pnpm + Turborepo : `apps/web` (Next.js), `apps/api` (NestJS), `apps/collab` (Hocuspocus/Yjs), `apps/worker` (compilation), `packages/db` (Prisma), `packages/shared` (types, Zod), `packages/ui` |
| Versions | Node.js 22 LTS ; Next.js, NestJS, Prisma, PostgreSQL et Redis en dernière version stable au démarrage, puis figées |
| Authentification | Sessions côté serveur dans Redis ; cookie `__Host-` (`Secure`, `HttpOnly`, `SameSite=Lax`), jamais sur `.integriscloud.com` |
| API | REST, OpenAPI (Swagger), validation de toutes les entrées |
| Éditeur | CodeMirror 6, Yjs, PDF.js |
| Navigateurs | Cible commune dans `.browserslistrc` : Chrome, Chrome Android et WebView Android, Samsung Internet, Firefox (ordinateur et Android) sortis depuis 3 ans (au 19 novembre 2026 : Chrome 120+, Samsung Internet 24+ et Firefox 120+), Safari iOS 15+. Le code exécuté par le navigateur (pages et workers, dépendances comprises, dont PDF.js) n'utilise que ce que ces versions connaissent, ou un polyfill chargé avant l'usage ; pas d'expression régulière avec lookbehind (refusée avant Safari 16.4). Contrôle du build en CI et test de bout en bout dans Chromium 120. Un navigateur plus ancien que la cible, ou trop limité (Opera Mini, UC Browser), voit sur chaque page un bandeau en français ou en anglais qui conseille une version à jour de Chrome ou de Firefox ; le bandeau ne bloque aucune page |
| File de compilation | BullMQ sur Redis |
| Stockage | MinIO (compatible S3) |
| E-mails | SMTP d'Integris |
| SMS | API SMS LigdiCash, expéditeur INTEGRIS |
| Déploiement | Docker Compose par serveur ; Nginx et Let's Encrypt sur le serveur Application |
| Code et CI | Dépôt GitHub privé ; GitHub Actions (lint, tests, build, compatibilité navigateurs du build) à chaque push ; déploiement par script SSH, déclenché manuellement |
| Environnements | Développement sur latex-dev (Docker Compose), préversion sur test-latex.integriscloud.com, et production |
| Surveillance | Journaux pino, Uptime Kuma avec alerte SMS ; Grafana et GlitchTip en V2 |
| Sauvegardes | `pg_dump` quotidien et miroir MinIO hors site ; 7 quotidiennes, 4 hebdomadaires, 3 mensuelles ; test de restauration mensuel |

| Serveur | IP | Modules |
| --- | --- | --- |
| Application | 102.204.24.220 | web, api, collab, Nginx |
| Données | 102.204.24.221 | PostgreSQL, Redis, MinIO |
| Compilation 1 | 102.204.24.222 | worker + conteneurs TeX Live |
| Compilation 2 | 102.204.24.223 | worker + conteneurs TeX Live |
| Développement (latex-dev) | 102.204.24.224 | toute la plateforme en Docker Compose, préversion test-latex.integriscloud.com |

Attribution des IP de production à confirmer avec l'administrateur Proxmox.

**Serveur de développement latex-dev** : Nginx sur l'hôte publie test-latex.integriscloud.com (protégé par mot de passe, non indexé) et relaie `/` vers `127.0.0.1:3000` (web), `/api/` vers `127.0.0.1:4000` (api) et `/collab` vers `127.0.0.1:1234` (collab, WebSocket). Docker publie tous les ports sur `127.0.0.1` uniquement. gVisor (`runsc`) est installé pour la compilation.

### Réseau et pare-feu

Les serveurs communiquent par leurs IP publiques (option B). Chaque serveur refuse tout par défaut, en entrée comme en sortie, sauf les flux ci-dessous ; tout trafic entre serveurs est chiffré en TLS.

| Source | Destination | Port | Usage |
| --- | --- | --- | --- |
| Internet | Application | 80, 443 | Site, API, WebSocket (80 redirige vers 443) |
| IP d'administration Integris | Les 4 serveurs | 22 | SSH par clé uniquement |
| Application | Données | 5432 | PostgreSQL (TLS, scram-sha-256) |
| Application | Données | 6379 | Redis (TLS, utilisateur `api` ; utilisateur `collab` du serveur de collaboration, limité à l'abonnement au canal `collab:events`) |
| Application | Données | 9000 | MinIO (TLS, clé `api`) |
| Compilation 1 et 2 | Données | 6379 | Redis (TLS, utilisateur `worker` limité aux files de compilation) |
| Compilation 1 et 2 | Données | 9000 | MinIO (TLS, clé `worker` limitée aux buckets de compilation ; sources du projet lues par URL présignées fournies par l'API) |
| Application | Internet | 443, 587 | API LigdiCash, API SMS, SMTP Integris |
| Données | Espace de sauvegarde hors site | 22 ou 443 | Sauvegardes quotidiennes |
| Les 4 serveurs | Dépôts Debian, registre Docker | 443 | Mises à jour |

- **Pare-feu** : nftables, politique par défaut « refuser » en entrée sur les 4 serveurs, et en sortie sur Données et Compilation.
- **PostgreSQL** : `pg_hba.conf` n'accepte que `hostssl` depuis l'IP de l'Application.
- **Redis** : port TLS uniquement, port en clair désactivé ; ACL avec un utilisateur `api`, un utilisateur `worker` restreint aux clés de la file de compilation (la file `notifications`, étape 14, n'est lue que par l'utilisateur `api`) et un utilisateur `collab` (serveur de collaboration) sans accès aux clés, limité à `SUBSCRIBE`, `UNSUBSCRIBE`, `PING` et `QUIT` sur le seul canal `collab:events`, où l'API publie les événements de collaboration (fichier remplacé ou supprimé, droits modifiés). Règle ACL : `user collab on >… resetkeys resetchannels &collab:events -@all +subscribe +unsubscribe +ping +quit`.
- **MinIO** : TLS ; une clé par service, avec une politique limitée à ses buckets. La clé `worker` n'a **aucun** droit sur le bucket `projects` : elle a seulement lecture et écriture sur `compile-output` et `compile-cache`, où chaque objet est rangé sous le préfixe de son projet. La clé `api` peut écrire et supprimer dans `compile-cache` (sans le lire) : à la création d'un projet depuis un modèle, elle y dépose le cache de compilation du modèle, produit par le worker dans `compile-output` (décision du 24 novembre 2026).
- **Sources d'une compilation** : pour chaque job, l'API génère une URL présignée MinIO en lecture (GET), une par fichier du projet, valable 5 minutes, et la place dans les données du job. Le worker télécharge les fichiers par ces URL, vérifie la taille et le chemin de chaque fichier, et n'écrit que dans son dossier de travail.
- **Certificats internes** : une autorité de certification interne signe les certificats de PostgreSQL, Redis et MinIO ; chaque client vérifie le certificat.
- **SSH** : clés uniquement, root interdit, fail2ban, accès depuis les IP d'administration seulement.
- **Cookies du portail** : vérifier que le portail Integris ne pose pas de cookies sur `.integriscloud.com` ; sinon ils seraient envoyés aux sous-domaines LaTeX.

**Règles de sécurité non négociables :**

- **Compilation isolée** : Docker avec gVisor ; un conteneur jetable par job, sans réseau, système de fichiers en lecture seule sauf le dossier de travail, utilisateur non root, aucune capacité, limites de CPU, mémoire, processus, durée et taille de sortie ; lecture et écriture TeX limitées au projet.
- **Serveurs de compilation** : ne joignent que Redis et MinIO ; aucun secret applicatif sur ces machines. Ils ne lisent les sources d'un projet que par les URL présignées (GET, 5 minutes, une par fichier) placées par l'API dans le job ; leur clé MinIO n'a aucun droit sur le bucket `projects`.
- **Contenu des utilisateurs** (PDF, images) servi depuis le sous-domaine frère `latex-files.integriscloud.com` (jamais un sous-domaine de `latex.`), par liens signés, sans cookie, avec CSP `sandbox`, `nosniff` et téléchargement forcé pour tout ce qui n'est ni PDF ni image matricielle.
- **Contrôle d'accès** vérifié côté serveur à chaque requête et à chaque connexion WebSocket de collaboration.
- **Paiement** : webhook LigdiCash vérifié, statut revérifié auprès de l'API, traitement idempotent.
- **OTP SMS** : limites par numéro, par IP et par jour ; CAPTCHA après échecs ; indicatifs autorisés configurables.
- **Téléversements** : type réel et taille contrôlés, stockage hors de la racine web.
- **Journal d'audit** des actions sensibles : sièges, rôles, paiements, partages, validations.
- **Tests** : unitaires sur quotas, droits, sièges, prix et prorata ; Playwright sur les parcours clés ; suite de fichiers `.tex` malveillants à chaque version.
- **Légal** : CGU, politique de confidentialité et mentions légales dès la V1 ; déclaration à la CIL par Integris.

## Lot Perfectionnement V1 (décision du 21 novembre 2026)

Lot réalisé après l'étape 14 et avant la mise en production (étape 15). Objectif : qu'un utilisateur obtienne un beau document sans connaître LaTeX. Les modèles personnels restent hors V1.

*Décision du 23 novembre 2026* : la bibliothèque de modèles devient la priorité absolue du lot, sans limite de temps, avant la mise en production. Elle passe d'environ 25 à environ 115 modèles (tableau ci-dessous).

**1. Bibliothèque de modèles publics** : environ 115 modèles originaux publiés par Integris, sans logo réel (emplacement de logo neutre). On peut s'inspirer des tendances de design courantes (Canva, Overleaf : barres latérales, frises, couvertures géométriques, grandes typographies), mais jamais copier un modèle précis, son code ni un design reconnaissable. Chaque modèle existe en français et en anglais : une seule fiche dans la galerie, deux variantes ; l'assistant de démarrage fait choisir la langue (babel, textes d'exemple et page de garde dans la langue choisie). Chaque modèle compile en pdfLaTeX avec les seuls paquets de l'image TeX Live de compilation ; la CI compile chaque variante de chaque modèle, en parallèle pour rester rapide (`scripts/check-templates.mjs`), et échoue si l'une ne produit pas de PDF, si sa compilation à froid dépasse 20 s ou si la première compilation d'un projet créé depuis le modèle (titre changé, cache du modèle) dépasse 8 s.

Au moins 5 modèles différents par type de document, et 15 CV tous différents. Les cinq modèles d'un type couvrent des styles bien distincts : moderne, classique, coloré, sobre, institutionnel. Les pages de garde des mémoires, thèses et rapports sont toutes différentes les unes des autres.

| Famille (ordre de réalisation) | Types de document | Modèles |
| --- | --- | --- |
| 1. Mémoires et rapports | Mémoire de Licence, mémoire de Master, thèse de doctorat, rapport de stage, rapport de projet, page de garde seule, protocole de recherche (plan provisoire) | 7 × 5 = 35 |
| 2. CV | CV | 15 |
| 3. Présentations | Présentation de soutenance (Beamer, dont un thème vert et or, et un modèle de soutenance de 15 minutes) | 5 |
| 4. Lettres | Lettre de motivation, lettre administrative | 2 × 5 = 10 |
| 5. Recherche | Article une colonne, article deux colonnes, poster | 3 × 5 = 15 |
| 6. Enseignement | Cours ou polycopié, fiche de TD/TP, sujet d'examen avec corrigé et barème (relié aux devoirs de l'étape 13), QCM | 4 × 5 = 20 |
| 7. Pro | Rapport d'activité, procès-verbal de réunion, devis, facture, livre ou roman | 5 × 5 = 25 |

Les 5 modèles refaits le 23 novembre 2026 comptent dans ces chiffres (Mémoire → mémoire de Master, Rapport de stage, Article scientifique → article une colonne, Présentation de soutenance, CV deux colonnes).

Le catalogue détaillé (nom, style, idée visuelle, polices, état de chaque modèle) est tenu dans `docs/catalogue-modeles.md`.

*Méthode, famille par famille et dans l'ordre du tableau* : Integris propose d'abord un catalogue (nom de chaque modèle, style et idée visuelle en une ligne) ; après validation, chaque modèle est construit, compilé, ses aperçus sont relus et le modèle est repris jusqu'à un résultat professionnel ; la famille est ensuite présentée dans la galerie avant de passer à la suivante.

*Exigence de qualité (décision du 23 novembre 2026)* : tous les modèles du lot, gratuits comme Signature, visent une qualité « galerie professionnelle », supérieure aux modèles de base d'Overleaf. Chaque modèle respecte les règles suivantes :
- a) une couverture ou une première page forte et distinctive : bandeaux et formes géométriques dessinés en TikZ, emplacement de logo neutre (à remplacer par celui de l'établissement ou de l'entreprise), hiérarchie typographique soignée ; les titres ne sont jamais coupés en fin de ligne ;
- b) un contenu d'exemple réaliste et complet, pour que la miniature paraisse pleine et finie : selon le type, chapitres, tableau, figure, équations, citations et bibliographie (références réelles et vérifiables, données marquées comme illustratives) ;
- c) une belle typographie disponible dans l'image TeX Live de compilation (par exemple Libertinus, IBM Plex, XCharter, Fira Sans, Source Sans), des titres de chapitres et de sections stylés (titlesec), des en-têtes et pieds de page soignés et des encadrés tcolorbox ;
- d) une palette de couleurs choisie dans l'assistant : vert et or (par défaut), bleu nuit, bordeaux, noir et blanc ; un seul jeu de sources par modèle, la palette étant une valeur du fichier principal (voir point 3) ;
- e) des aperçus de deux pages, couverture et page intérieure représentative, et des cartes au format de la page (paysage pour les présentations et les posters, voir point 4) ;
- temps de compilation (décision du 24 novembre 2026), mesurés dans le bac à sable comme la limite des offres (durée de latexmk) : la première compilation d'un projet créé depuis le modèle avec la combinaison de la galerie (profil, domaine et couverture de l'aperçu), avec son contenu d'exemple, prend moins de 8 s ; la compilation complète à froid (aperçu, aucun cache) prend moins de 20 s, bien en deçà de la durée de l'offre Gratuite, et c'est aussi la limite de la première compilation d'un projet créé avec un autre profil, un autre domaine ou une autre couverture (décision du 24 novembre 2026), qui démarre sans cache. Pendant une compilation sans cache (première compilation hors combinaison de la galerie, import ZIP), l'éditeur affiche « Première compilation de votre document, cela peut prendre une quinzaine de secondes ». latexmk ne relance une passe que si des références ou des numéros de page restent instables ; le seul nombre total de pages réécrit par LaTeX n'en déclenche pas. Pour y parvenir : BibTeX plutôt que Biber (Biber coûte environ 11 s dans le bac à sable), préambule allégé (ni siunitx ni csquotes ; bibliothèques TikZ et paquets limités à ce que le modèle utilise), couverture dessinée en TikZ simple, et cache du modèle : la compilation d'aperçu garde les fichiers intermédiaires (aux, toc, bbl…) de chaque variante, et un projet créé depuis le modèle démarre avec ce cache, si bien que sa première compilation ne fait qu'un passage au lieu de trois.

Avant publication, chaque modèle est compilé, ses aperçus sont relus page à page et le modèle est repris jusqu'à un résultat professionnel. Le style d'un modèle (polices, couleurs, couverture, titres) est dans un fichier `.sty` du projet, commenté, que l'utilisateur peut modifier ; les deux variantes de langue partagent ce fichier.

*Protocole de recherche (plan provisoire)*, décision du 24 novembre 2026 : thème, auteur, directeur ; I. Problématique (question principale, questions spécifiques QS1…, objectif général, objectifs spécifiques OS1…, hypothèses H1…) ; II. Démarche méthodologique envisagée ; III. Tableau de cohérence (questions spécifiques, objectifs spécifiques, hypothèses, vérification dans le mémoire), sur plusieurs pages si besoin ; IV. Plan détaillé. Un environnement « tableau de cohérence » réutilisable est aussi fourni dans les mémoires. *Soutenance de 15 minutes* (famille Présentations) : introduction (contexte, choix du sujet, question principale, objectifs, méthodologie), structure d'accueil, travaux, résultats et suggestions, conclusion (apports, limites, perspectives), remerciements.

*Références fournies par les utilisateurs* : seules leur structure et leurs règles sont reprises, jamais leur texte, leurs logos ni les noms des personnes (étudiants, jurys, encadreurs) ; tout contenu d'exemple reste fictif. Les nouvelles références viendront plus tard et s'ajouteront sans tout refaire.

**2. Collection Signature** : 6 à 8 modèles au design soigné, en plus des modèles gratuits ci-dessus (chaque besoin garde au moins un modèle gratuit). Réservés aux offres payantes (Standard, Team, Business, selon l'offre effective de l'utilisateur). En Gratuit, leur fiche et leur aperçu restent visibles avec un badge « Signature » et une invitation à passer au Standard ; la création d'un projet depuis un modèle Signature est refusée côté serveur. Un projet déjà créé depuis un modèle Signature reste à l'utilisateur, entier et modifiable, si l'abonnement s'arrête (sous les règles ordinaires de lecture seule au-delà des limites du plan). Tous les autres modèles et l'assistant de démarrage sont gratuits.

**3. Assistant de démarrage** : après le choix d'un modèle, un formulaire propre au modèle (titre, sous-titre, auteur, ministère, établissement, école, UFR ou département, filière, option, laboratoire, école doctorale, entreprise d'accueil, période de stage, maître de stage et sa fonction, encadreur ou directeur et sa fonction, co-encadrant, président et rapporteur du jury, numéro d'ordre, année universitaire, date, pays et devise, profil d'établissement, domaine des exemples, couverture, langue…) remplit le projet créé : page de garde prête, document dans la langue choisie. L'assistant ne pose que les champs déclarés par le modèle choisi et par le profil. Règles :
- le sous-titre est facultatif et vide par défaut ; l'année universitaire vaut par défaut l'année en cours (« 2026–2027 » à partir de septembre) ; le jury d'exemple est neutre (« Pr Prénom NOM, Président ») ;
- quand une valeur suit « de », l'élision est automatique (« École supérieure d'informatique », « Master de gestion ») ; la devise garde l'espace après la virgule ;
- les textes d'exemple restent cohérents avec le titre choisi : l'assistant demande le domaine (voir point 7) et pose un contenu d'exemple de ce domaine, ou un plan vide commenté ; le résumé, les mots-clés et le jury d'exemple suivent ;
- les champs sont déclarés dans les sources du modèle par un marqueur sur la ligne qui définit la valeur, par exemple `\newcommand{\IntegrisTitre}{Titre du mémoire} % @field title` : le modèle compile tel quel avec ses valeurs d'exemple. Seules les clés de la liste fixée par Integris sont proposées ; les autres marqueurs sont ignorés ;
- tous les champs sont facultatifs : un champ laissé vide garde la valeur d'exemple ; le nom du projet est prérempli avec le titre ;
- les valeurs saisies sont échappées pour LaTeX (aucune commande n'est injectée), sur une ligne, 200 caractères au plus ;
- la palette de couleurs est un champ à choix (`% @field palette`, valeurs `vertor`, `nuit`, `bordeaux`, `noiretblanc`) : l'assistant la propose sous forme de pastilles, vert et or par défaut ; toute autre valeur est refusée ;
- en-tête officiel (`% @field country` et `% @field motto`) : l'assistant propose le pays parmi Burkina Faso (par défaut), Côte d'Ivoire, Mali, Niger, Togo, Bénin et Sénégal, et préremplit la devise nationale, qui reste modifiable ; les devises, vérifiées dans les textes constitutionnels, et leurs sources sont dans `docs/catalogue-modeles.md` ;
- l'assistant vaut pour les modèles publics, ceux ajoutés au back-office et les modèles officiels d'un établissement qui contiennent ces marqueurs ; sans marqueur, seuls le nom du projet et la langue sont demandés.

**4. Galerie de modèles** : une carte par modèle avec l'aperçu de sa première page (dans la langue de l'interface quand la variante existe), le nom, le type, le style, les langues et les badges (Signature, officiel de l'établissement). Onglets par famille (Études, Recherche, Enseignement, Pro et personnel, et « Mon établissement » pour les modèles officiels), recherche par mot (nom, description, type, style) et filtres (type de document, style, langue ; gratuit ou Signature).
- *À l'échelle d'environ 115 modèles* : chaque modèle a un type de document (mémoire de Licence, mémoire de Master, thèse, rapport de stage…) et une étiquette de style parmi moderne, classique, coloré, sobre et institutionnel. Sans filtre de type, la galerie regroupe les modèles par type : une section par type (titre et nombre de modèles) montre ses modèles côte à côte ; choisir un type n'affiche que ses modèles. Le back-office choisit le type et le style à l'ajout d'un modèle ; un établissement choisit le style (ses modèles restent de type « Modèle officiel », sous l'onglet « Mon établissement »). La galerie publique (sans compte, modèles publics seulement) est aussi mise en avant sur la page d'accueil ; « Utiliser ce modèle » mène à l'inscription ou à la connexion, puis à l'assistant. Dans l'application, la galerie remplace l'onglet « Modèle » de « Nouveau projet ».
- *Aperçus* : produits automatiquement par les serveurs de compilation pour chaque variante de chaque modèle (Integris, back-office, officiels), à l'ajout et à chaque changement de ses sources : compilation pdfLaTeX dans le bac à sable ordinaire (mêmes limites et isolation), puis images JPEG de deux pages tirées dans le même conteneur : la couverture et une page intérieure. Par défaut, les pages 1 et 2 ; le fichier principal peut en désigner d'autres par une ligne `% @preview-pages 1 11` (une ou deux pages, de 1 à 99). Les images sont servies par le domaine des fichiers par lien signé, comme les PDF. La carte de la galerie prend le format de la première page : portrait (A4) ou paysage (16:9) pour les présentations et les posters ; la page du modèle montre les deux pages.
- *Contrôle à l'ajout* : une archive sans fichier `.tex` principal (un fichier qui commence par `\documentclass`, dans chaque dossier `fr/` et `en/` pour un modèle bilingue) est refusée avec un message clair, au back-office comme pour les modèles officiels d'un établissement.
- *Publication* : un modèle (back-office ou officiel d'un établissement) ne peut être publié que si l'aperçu de ses sources actuelles a réussi. Tant que l'aperçu est en cours ou en échec, il reste en brouillon : le bouton « Publier » est désactivé et l'écran explique pourquoi (aperçu en préparation, archive vide ou illisible, fichier principal introuvable, erreurs de compilation avec les premières erreurs traduites comme dans l'éditeur, délai ou mémoire dépassés). Un modèle publié dont un nouvel aperçu échoue repasse en brouillon avec l'explication. La galerie et l'assistant ne proposent que les modèles publiés dont l'aperçu des sources actuelles est prêt ; les modèles fournis par Integris (seed) sont publiés d'office mais n'apparaissent qu'une fois leur aperçu prêt.
- *Variantes dans l'archive* : un modèle bilingue range ses sources dans deux dossiers `fr/` et `en/` à la racine du ZIP ; sinon les sources sont à la racine et l'ajout précise la langue (français par défaut).

**5. Barre « Insérer » dans l'éditeur** : tableau (avec un petit éditeur visuel de lignes et colonnes), image, équation, citation, note de bas de page, liste ; chaque action insère le code LaTeX correspondant au curseur, pour le propriétaire et les éditeurs. Une image collée ou glissée dans l'éditeur est téléversée dans le projet (mêmes contrôles de type, de taille et de quota que tout téléversement) puis insérée automatiquement. Un mini-guide LaTeX en français et en anglais est intégré à l'éditeur.

**6. Premier lancement** : une visite guidée au premier lancement crée un projet d'exemple et montre quatre étapes (écrire, compiler, partager, soumettre) ; elle peut être passée et relancée. Les écrans vides (aucun projet, aucune soumission, aucun commentaire, aucune notification…) expliquent quoi faire et proposent l'action utile.

**7. Profils d'établissement, domaines et assemblage** (décisions du 24 novembre 2026)

*Assemblage* : un projet créé depuis la galerie combine trois éléments choisis dans l'assistant. Le **modèle** donne le style (couverture, couleurs, polices par défaut, titres, encadrés) ; le **profil d'établissement** donne la structure et les règles de présentation ; le **domaine** donne les textes d'exemple. L'API assemble le projet à la création. Les aperçus de la galerie montrent chaque modèle avec le profil « Norme générale Burkina » et un domaine par défaut. Chaque type garde ses cinq couvertures design ; les profils sont indépendants des modèles.

*Paramètres d'un profil* : liste et ordre des pages liminaires ; sommaire (au début, non paginé, chapitres seulement) et/ou table des matières (au début ou à la fin, nombre de niveaux) ; pagination de l'introduction (romaine ou arabe) ; position du numéro de page (centré ou à droite) ; titres de chapitre (« CHAPITRE 1 : TITRE » sur une ligne, ou « CHAPITRE 1 » puis le titre en dessous) ; numérotation des titres (décimale 1, 1.1, 1.1.1, ou classique française I, A, 1, a) ; numérotation des figures et tableaux (par chapitre « 1.1 », continue, ou tableaux en chiffres romains « Tableau IV ») ; format des légendes (« Figure 3 : Titre » ou « Figure 1.3 – Titre », toujours « Tableau » et jamais « Table », ligne « Source : … » sous l'objet) ; bibliographie (numérotée [n] dans l'ordre d'apparition, ou alphabétique avec citation (Auteur, année)) ; police, taille, interligne et marges ; annexes à pagination séparée ; plan préinstallé et consignes en commentaires.

*Couverture conforme* : un profil qui décrit une couverture l'ajoute comme choix « Couverture conforme au profil », disponible avec n'importe quel modèle du type. Quand l'utilisateur choisit ce profil, la couverture conforme est présélectionnée avec la mention « Conforme aux consignes de l'établissement », et les cinq couvertures design restent proposées à côté. Avec « Norme générale Burkina », la couverture design choisie dans la galerie reste présélectionnée.

*Noms et mentions* : les profils portent le nom réel et complet de l'établissement, sans aucun logo réel, avec sous chacun la mention « Selon les consignes publiées par l'établissement — modèle non officiel, sans lien avec l'établissement ». Un établissement client Business peut publier son propre modèle officiel (modèles officiels, voir étape 13) : il apparaît alors en premier pour ses membres, avec le badge « Officiel ».

*Profils de départ* :
1. « Norme générale Burkina » (par défaut) : couverture conforme possible en deux colonnes (à gauche ministère, secrétariat général, université ou institut, école, séparés par des lignes d'astérisques ou de tirets ; à droite « BURKINA FASO » et la devise), deux emplacements de logo (établissement et structure d'accueil), thème centré dans un encadré, auteur, maître de stage et sa fonction, superviseur ou directeur et sa fonction, année académique ; pages liminaires en chiffres romains : dédicace facultative (sans référence religieuse), remerciements, avant-propos (une page), résumé (250 mots au plus), abstract, sommaire au début, listes des tableaux et des figures, sigles et abréviations par ordre alphabétique ; table des matières détaillée à la fin ; marges de 2,5 cm, 12 pt, interligne 1,5 ; option « avant soutenance » (nom seul) ou « version finale » (« Présenté par »).
2. « Université Nazi BONI – ESI – Master » : couverture conforme avec cadre fin, ministère, université et école séparés par de courts filets, logo centré, « MÉMOIRE DE MASTER », filière et option, « THÈME : » et sujet encadré, « Présenté(e) par », période de stage, grille du jury 2 × 2 (directeur de mémoire, maître de stage, président, rapporteur : nom en gras puis titre et établissement), année académique ; liminaires : avant-propos (établissement et structure d'accueil), remerciements, résumé, abstract, SOMMAIRE, listes, sigles (tableau sur plusieurs pages) ; INTRODUCTION GÉNÉRALE non numérotée ; « CHAPITRE N : TITRE EN MAJUSCULES », chaque chapitre sur une nouvelle page, commençant par « N.1 Introduction » et finissant par « N.x Conclusion » ; quatre niveaux de sections ; figures et tableaux numérotés par chapitre ; CONCLUSION GÉNÉRALE ; RÉFÉRENCES BIBLIOGRAPHIQUES ET WEBOGRAPHIQUES numérotées avec « visité le » ; TABLE DES MATIÈRES complète à la fin ; numéro centré en bas, sans en-tête.
3. « Université Nazi BONI – ESI – Licence (guide officiel) » : EB Garamond, 12 pt pour les liminaires et 14 pt pour le corps, justifié, interligne 1,5 ; titres liminaires centrés, en majuscules et en gras ; chapitres et annexes sur deux lignes en interligne simple (« CHAPITRE X » puis un titre de 12 mots au plus), chaque chapitre sur une nouvelle page ; chiffres romains de l'avant-propos à l'introduction générale incluse, puis arabes ; ordre : avant-propos (une page), remerciements (une page), résumé et abstract (250 mots au plus chacun), TABLE DES MATIÈRES au début sur trois niveaux (pas de sommaire), listes, sigles ; légendes « Tableau n : Titre » au-dessus et « Figure n : Titre » en dessous, numéro en gras et titre en italique, objets centrés, espacements 12 pt avant et 6 pt après pour les tableaux, 6 pt avant et 12 pt après pour les figures ; équations numérotées (n) à droite ; citations [n] dans l'ordre d'apparition ; plan préinstallé avec les consignes du guide en commentaires : introduction générale (domaine, projet, résultats attendus, annonce du plan ; 25 à 40 lignes), chapitre 1 présentation du contexte de stage (école, structure d'accueil, projet : problématique, objectifs, résultats attendus, gestion du projet avec acteurs et planning), chapitre 2 analyse de l'existant et démarche de résolution, chapitre 3 généralités sur les solutions existantes (concepts, solutions, étude comparée avec critères pondérés, choix justifié), chapitre 4 présentation détaillée des solutions retenues (architecture, ressources, schéma, coût), chapitre 5 implémentation technique (installations, configurations, tests, bilan : planning réel, écarts, limites, perspectives), chaque chapitre avec une introduction et une conclusion de 5 à 10 lignes, conclusion générale (25 à 40 lignes).
4. « IAM Ouagadougou – Licence/DTS » : 25 à 45 pages hors annexes, marges de 2,5 cm, Times 12 ou équivalent libre, interligne 1,5 ; tableaux numérotés en chiffres romains, titre au-dessus et source en dessous ; figures en chiffres arabes, titre et source en dessous ; liminaires : dédicace facultative, remerciements, sigles par ordre alphabétique, listes, avant-propos (une page), résumé (250 mots), sommaire au début (parties ou chapitres seulement) ; plan préinstallé en chapitres (introduction : contexte, problématique, objectifs général et spécifiques, méthodologie, annonce du plan ; chapitre 1 présentation de l'entreprise et de son secteur ; chapitre 2 généralités sur le sujet et méthodologie ; chapitre 3 résultats et bilan du stage : missions, résultats, difficultés et solutions, apports, suggestions) ou en deux parties (cadre théorique, cadre pratique) ; conclusion (résumé, rappel des propositions, ouverture) ; bibliographie alphabétique au format « NOM, Prénom. Titre en italique, n° d'éd., lieu, éditeur, année, nombre de pages. » avec ses variantes (article, chapitre, thèse, mémoire, encyclopédie, site web « [En ligne] … (page consultée le …) », « et al. » au-delà de trois auteurs), par une configuration biblatex utilisant le moteur BibTeX (sans Biber), testée, sans type de fichier supplémentaire dans les projets ; annexes à pagination séparée ; table des matières à la fin.
5. « ISFP – Master (gestion) » : couverture conforme avec nom et emplacement de logo de l'établissement, « Mémoire présenté en vue de l'obtention du Master en … », lieu et période du stage, thème, « Présenté par », maître de stage à gauche et directeur de mémoire à droite avec leurs fonctions, année universitaire ; page de titre qui reprend la couverture ; liminaires dans cet ordre : dédicace facultative, remerciements, sigles, listes, résumé (une page), préambule de l'établissement, sommaire ; exactement trois chapitres sans parties (approche théorique avec questions de recherche, hypothèses, objectifs, concepts et revue de littérature ; méthodologie et cadre institutionnel ; résultats et propositions), chacun avec introduction et conclusion partielles ; conclusion générale (rappel, limites, perspectives) ; bibliographie complète ; annexes ; table des matières à la fin ; recto seul, Times 12 ou équivalent libre, interligne 1,5, marge gauche de 3 cm et 2,5 cm ailleurs, numéro en bas à droite ; numérotation classique française par défaut ; 45 à 60 pages conseillées.

*Domaines des exemples* : Informatique ; Santé ; Gestion ; Droit, lettres et sciences humaines ; Sciences de l'ingénieur et environnement (génie civil, énergie, électricité, agronomie, eau et assainissement) ; ou « Aucun exemple » (plan vide commenté). Chaque domaine fournit, en français et en anglais, des textes d'exemple fictifs pour les rubriques du plan (contexte, problématique, objectifs, méthode, résultats, discussion, conclusion), un résumé et des mots-clés, une figure, un tableau, une équation quand le domaine s'y prête, des sigles et une bibliographie de références réelles.

*Mise en œuvre* : le style d'un modèle assemblé est un paquet (`integris-<modèle>.sty`) décrit par un fichier `modele.json` (type, domaine de l'aperçu, champs de sa couverture) ; les profils, les couvertures conformes, les domaines et les textes communs forment une bibliothèque commune déposée par le seed dans le stockage des modèles, lue par l'API à la création d'un projet. Les règles d'un profil sont des options de `integris-profil.sty` (police imposée ou non, numérotation, titres, légendes, marges, pied de page) écrites dans `profil.tex`, que l'étudiant peut lire et modifier ; le style du modèle garde ses couleurs et sa couverture, la numérotation du modèle étant conservée avec la norme générale. Le choix du domaine propose d'abord « Exemples de l'aperçu ». Quand le titre saisi diffère de celui de l'exemple, le résumé, l'abstract et les mots-clés deviennent des consignes de rédaction ; le jury reste neutre (« Pr Prénom NOM ») tant qu'il n'est pas saisi ; le sous-titre est vide par défaut ; l'année universitaire par défaut est l'année en cours (à partir de septembre) ; « de » est élidé devant une voyelle ou un h muet. Le cache de compilation de l'aperçu n'est donné qu'aux projets qui gardent le profil, le domaine et la couverture de la galerie. La page intérieure de l'aperçu est le début du chapitre de résultats, repérée à la compilation. La CI compile chaque modèle dans les deux langues, chaque profil avec un modèle témoin et le plan vide, et refuse un journal qui signale des références non définies ou une compilation à relancer.

*Famille 1 : profils par type* (décisions du 24 novembre 2026) : mémoire de Licence et rapport de stage : Norme générale Burkina, ESI – Licence, IAM ; mémoire de Master : Norme générale Burkina, ESI – Master, ISFP ; rapport de projet et thèse de doctorat : Norme générale Burkina, avec un plan propre au type (projet en quatre chapitres : contexte et objectifs, analyse et conception, réalisation et résultats, bilan ; thèse en cinq chapitres : état de l'art, matériel et méthodes, modélisation, résultats, discussion générale) ; page de garde seule : la couverture du modèle ou l'une des trois couvertures conformes (Burkina, ESI – Master, ISFP), en un seul choix ; protocole de recherche : la structure du catalogue (I. Problématique, II. Démarche méthodologique, III. Tableau de cohérence, IV. Plan détaillé) avec la présentation des profils Burkina, ESI – Master, ESI – Licence ou ISFP. Les couvertures conformes nomment le type de document et le rôle de l'encadreur selon le type (« Rapport de stage », « Encadreur pédagogique » ; « Thèse de doctorat », « Directeur de thèse »…) et n'affichent ni structure d'accueil ni maître de stage quand le type n'en a pas. Avant-propos et remerciements ont un texte propre à la thèse et au rapport de projet. La table des matières finale se place avant les annexes, pour garder une pagination continue. Les données sans champ dans l'assistant restent des macros modifiables du style, avec des valeurs neutres : équipe, durée, version et statut d'un projet ; membres supplémentaires du jury d'une thèse. Chaque domaine fournit aussi un texte de terrain d'étude (thèse, protocole, plan général) et les rubriques du protocole (questions, hypothèses, tableau de cohérence, plan détaillé).

## Brief pour le designer

Produit : **Integris LaTeX**, un produit Integris Cloud. Public : étudiants, enseignants et chercheurs d'Afrique de l'Ouest, souvent sur smartphone et avec une connexion lente. L'interface doit être légère, lisible, bilingue (français et anglais), en mode clair et sombre, et cohérente avec l'identité Integris Cloud.

**Contraintes :** chaque écran existe en version ordinateur et mobile ; prévoir les états vide, chargement, erreur, hors connexion et quota atteint ; les montants sont en FCFA ; les textes doivent supporter l'anglais, souvent plus court, et le français, souvent plus long.

| Zone | Écrans | États à prévoir |
| --- | --- | --- |
| Public | Accueil, tarifs, modèles publics, CGU, confidentialité | — |
| Compte | Inscription par téléphone, code OTP, connexion, mot de passe oublié, profil, vérification d'e-mail | Code invalide, trop de tentatives, numéro non autorisé |
| Projets | Liste des projets, nouveau projet (vide, modèle, ZIP), galerie de modèles, corbeille | Aucun projet, limite de 3 projets atteinte (Gratuit) |
| Éditeur | Arborescence, code, PDF, barre de compilation, panneau commentaires et soumissions, historique des versions, partage | Compilation en file (position), en cours, réussie, erreurs, délai dépassé, lecture seule, collaborateurs en ligne |
| Soumissions | Nouvelle soumission (fichiers, message, date limite), fil d'une soumission, comparaison entre versions | Chaque statut, de brouillon à validé ; fichiers verrouillés |
| Encadrement (Business) | Tableau de bord des étudiants suivis | Aucun étudiant, retards, échéances proches |
| Abonnement | Choix du plan, calcul du prix (sièges, durée, code promo), paiement LigdiCash, historique des reçus | Paiement en attente, réussi, échoué ; période de grâce |
| Organisation (Team, Business) | Membres et sièges, invitations, consommation par membre, groupes et affectations (Business), modèles officiels (Business) | Sièges complets, siège en attente de 30 jours, alertes 80 % et 100 % |
| Notifications | Centre de notifications | Aucune notification |
| Back-office Integris | Tableau de bord, plans et prix, utilisateurs, organisations, paiements, codes promo, modèles publics | — |

**Composants récurrents :** bandeau de quota, badge de plan, badge de statut de soumission, sélecteur de rôle, carte de projet, sélecteur de langue.

## Plan de développement avec Claude Code

Quinze étapes, plus le lot Perfectionnement V1 (P1 à P10) entre les étapes 14 et 15, à confier à Claude Code dans cet ordre. Une étape n'est commencée que lorsque la précédente remplit son critère de fin et que `pnpm build` passe. Commit uniquement à la fin d'une étape, sur demande explicite.

| # | Étape | Terminée quand |
| --- | --- | --- |
| 1 | Monorepo, Docker Compose de développement, CI GitHub Actions, `CLAUDE.md`, i18n français et anglais | `pnpm dev` lance web, api, collab et worker ; la CI passe |
| 2 | Schéma Prisma complet, migrations, données initiales (4 plans, modèles de base) | Migration appliquée ; plans visibles en base |
| 3 | Authentification : OTP SMS, sessions Redis, e-mail et mot de passe, limites anti-abus, choix de l'espace | Inscription et connexion de bout en bout ; tests des limites |
| 4 | Projets et fichiers : création (vide, modèle, ZIP), arborescence, MinIO, corbeille | Un projet se crée, s'importe et se supprime |
| 4 bis | Compléments aux fichiers (décision du 20 novembre 2026, après l'étape 9) : dossiers vides, déplacement par glisser-déposer et « Déplacer vers… », téléchargement ZIP, compteur de mots | Un dossier vide se crée ; un fichier déplacé garde collaboration, commentaires, historique et verrous ; le ZIP téléchargé se réimporte |
| 5 | Éditeur : CodeMirror 6, autocomplétion, plan du document, recherche | Un `.tex` s'édite confortablement |
| 6 | Compilation : BullMQ, worker, conteneur gVisor, cache, erreurs traduites, PDF.js, SyncTeX | Un mémoire de 80 pages compile ; la suite malveillante échoue proprement |
| 7 | Collaboration : Hocuspocus, droits à la connexion, curseurs, historique des versions | Deux personnes éditent sans conflit ; restauration d'une version |
| 8 | Partage, rôles (dont Encadrant), liens publics, commentaires avec propositions de remplacement | Les cinq rôles respectent le tableau des droits |
| 9 | Soumissions : version figée, statuts, validation et verrouillage, comparaison | Cycle complet de brouillon à validé |
| 10 | Plans, quotas et consommation : contrôles, blocages, alertes | Chaque quota de la grille est appliqué et testé |
| 11 | Paiement LigdiCash : calcul des prix, prorata, codes promo, webhook, reçus PDF par e-mail, rappels et grâce | Paiement de test qui active un plan ; reçu reçu par e-mail |
| 12 | Team et Business : sièges, invitations, import CSV, rattachements, administrateurs, classes et filières, tableau de bord d'encadrement | Un Business de 10 sièges fonctionne de bout en bout |
| 13 | Devoirs et secrétariat : devoirs (sujet, corrigé, barème), demandes d'impression, verrouillage à date, filigrane, lien à usage unique, journal d'accès | Un sujet reste inaccessible avant sa date ; chaque accès apparaît au journal |
| 14 | Back-office Integris et notifications (application, SMS, e-mail) | Plans, prix et codes promo modifiables sans code |
| P1 | Perfectionnement V1, jour 1 : galerie (application, page publique, accueil) avec aperçus de la première page produits par les serveurs de compilation, catégories, recherche et filtres ; assistant de démarrage ; avec les modèles existants | Un visiteur trouve un modèle par la recherche, voit son aperçu, s'inscrit et obtient un projet dont la page de garde porte ses informations |
| P2 | Perfectionnement V1 : galerie à l'échelle (type de document, étiquettes de style, regroupement par type, filtres) ; compilation de chaque variante de chaque modèle dans la CI, en parallèle ; famille 1, Mémoires et rapports (30 modèles), après validation de son catalogue | Les 30 modèles compilent dans la CI dans les deux langues (à froid en moins de 20 s, première compilation d'un projet créé depuis le modèle en moins de 8 s), avec leurs aperçus de deux pages ; les 30 pages de garde sont toutes différentes ; la famille est présentée dans la galerie |
| P3 | Perfectionnement V1 : famille 2, CV (15), après validation du catalogue | 15 CV tous différents, en galerie, compilés dans la CI |
| P4 | Perfectionnement V1 : famille 3, présentations de soutenance (5, dont un thème vert et or) | Idem, en cartes paysage |
| P5 | Perfectionnement V1 : famille 4, lettres (motivation et administrative, 10) | Idem |
| P6 | Perfectionnement V1 : famille 5, recherche (articles une et deux colonnes, poster, 15) | Idem, posters en cartes au format de la page |
| P7 | Perfectionnement V1 : famille 6, enseignement (cours, TD/TP, sujet d'examen, QCM, 20) | Un sujet d'examen créé depuis la galerie devient un devoir de l'étape 13 ; tous les modèles compilent dans la CI |
| P8 | Perfectionnement V1 : famille 7, pro (rapport d'activité, procès-verbal, devis, facture, livre, 25) ; Collection Signature (droits selon l'offre, badge, invitation au Standard) | Un compte Gratuit voit un modèle Signature mais ne peut pas l'utiliser ; un compte Standard l'utilise ; environ 115 modèles en galerie |
| P9 | Perfectionnement V1 : barre « Insérer » (tableau avec éditeur visuel, image, équation, citation, note, liste), images collées ou glissées, mini-guide LaTeX | Chaque insertion compile ; une image collée est téléversée et insérée |
| P10 | Perfectionnement V1 : visite guidée au premier lancement (projet d'exemple, 4 étapes), écrans vides explicatifs, finitions | Un nouveau compte suit la visite jusqu'à la soumission ; chaque écran vide propose une action |
| 15 | Mise en production : durcissement des 4 serveurs, Nginx, TLS, sauvegardes, Uptime Kuma, pages légales | latex.integriscloud.com en ligne ; restauration testée |

L'intégration des maquettes du designer se fait écran par écran à partir de l'étape 3, dès qu'elles sont prêtes. En attendant, Claude Code utilise des composants neutres de `packages/ui`.

## Points ouverts

- [ ] Liste des IP d'administration autorisées en SSH
- [ ] Confirmer l'attribution des 4 IP aux rôles
- [ ] Paramètres SMTP d'Integris (hôte, port, compte d'envoi, adresse expéditrice)
- [ ] Identifiants LigdiCash du compte marchand Integris (test et production) et expéditeur SMS INTEGRIS
- [ ] Taux de TVA et facture certifiée : avis du comptable d'Integris (le taux se règle par `VAT_RATE_PERCENT`, 0 en attendant)
- [ ] **Bloquant pour la mise en production** : raison sociale, RCCM, IFU et adresse d'Integris Cloud pour les reçus (`BILLING_COMPANY_NAME`, `BILLING_RCCM`, `BILLING_IFU`, `BILLING_ADDRESS`) ; l'API refuse de démarrer en production tant que l'une d'elles est vide
- [ ] Portée des cookies du portail Integris (doivent rester limités à leur sous-domaine)
- [ ] Premiers modèles de mémoires (normes de 3 universités)
- [ ] Maquettes du designer : éditeur en priorité
- [ ] RAM de latex-dev à passer de 8 à 16 Go
- [ ] Durée de conservation des sujets d'examen figés (bucket `exam-papers`) : conservés sans limite en attendant
- [ ] Précompilation du préambule de chaque projet (format TeX gardé en cache, reconstruit quand le préambule ou un fichier qu'il lit change) : environ 2 s gagnées par passage, soit un mémoire de 60 pages vers 15 s à froid au lieu de 21 s ; à étudier après la mise en production
- [ ] Barème de dégressivité Business au-delà de 100 sièges : taux, périodes concernées (annuel seul ou aussi mensuel), sièges concernés (tous ou seulement au-delà de 100)
