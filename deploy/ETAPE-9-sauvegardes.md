# Étape 9 : sauvegardes et supervision

Les 4 serveurs sauvegardent chaque nuit, chiffré, vers latex-dev ; une première sauvegarde et un
vrai test de restauration sont faits ; la rétention est lancée depuis votre PC ; Uptime Kuma
(sur latex-dev) et une surveillance externe gratuite surveillent le site et les sauvegardes.
**C'est la dernière étape avant le premier testeur.**

Même modèle que les étapes précédentes : **contrôles en lecture seule** (parties 1 à 3), **point
d'arrêt** (partie 4), **lancement** (parties 5 à 7), **rétention et supervision** (parties 8 et
9), **vérifications** (parties 10 et 11). Kit du commit `71cce22`. Tous les appels qui attendent
sont bornés (`timeout -k`). Une commande à la fois, surtout quand un mot de passe est demandé.

- **latex-dev** : c'est **vous** qui lancez ses commandes, dans la fenêtre bash de latex-dev,
  depuis `~/integris-kit-71cce22`, une copie de travail du dépôt **détachée au commit exact du
  kit**, créée et vérifiée à la ligne 1 (le dépôt `~/integris-latex`, où tournent `pnpm dev` et
  test-latex, n'est pas touché). latex-dev ne se connecte jamais à la production : elle
  ne fait que recevoir des sauvegardes chiffrées sur 172.16.0.224:8443.
- **Production** : depuis votre PC, `ssh prod1` (app-latex), `ssh prod2` (data-latex),
  `ssh prod3` (compilation-1), `ssh prod4` (compilation-2).

## 0. À préparer avant de commencer

- **Le mot de passe de chiffrement des sauvegardes** (restic) : 20 caractères au moins, le
  **même** sur les 4 serveurs, créé dans votre gestionnaire de mots de passe. Sans lui, aucune
  sauvegarde ne se relit. Il n'est jamais sur latex-dev ni dans Git.
- **Le mot de passe du compte de rétention** (`integris-admin` de latex-dev), un autre, dans
  votre gestionnaire.
- **restic sur votre PC**, pour la rétention (partie 8) : `sudo apt install restic` (Debian ou
  Ubuntu, ou WSL).
- **Une adresse e-mail** pour UptimeRobot (partie 9.2), qui envoie lui-même ses alertes par
  e-mail. **Aucun compte SMTP sur latex-dev**, ni celui de l'application ni un autre.
- **Le bot Telegram des alertes d'Uptime Kuma**, que vous créez vous-même auprès de `@BotFather`
  (`/newbot`), sous le nom que vous choisissez. Gardez son **jeton** dans votre gestionnaire de
  mots de passe : vous le saisirez vous-même dans l'interface d'Uptime Kuma (ligne 29), jamais
  dans Git, jamais dans un fichier ni une commande. Envoyez ensuite un premier message
  (`/start`) au bot depuis le compte Telegram (ou le groupe) qui recevra les alertes.

## 1. latex-dev (vous, fenêtre bash) : contrôles en lecture seule

Ligne 1 : **le kit que vous lancerez en sudo**. Une copie de travail détachée du dépôt au
commit du kit (`git worktree`, créée une seule fois), puis la vérification que HEAD y est
exactement ce commit et que `git status --porcelain` est vide. **Si la réponse commence par
`ARRÊT`, n'allez pas plus loin** et envoyez-la moi. Toutes les commandes suivantes de latex-dev
se lancent depuis ce dossier.

```sh
cd ~/integris-latex && { [ -d ~/integris-kit-71cce22 ] || git worktree add -q --detach ~/integris-kit-71cce22 71cce22ba7790f63a019cece67206baa9c667a77; } && cd ~/integris-kit-71cce22 && if [ "$(git rev-parse HEAD)" = 71cce22ba7790f63a019cece67206baa9c667a77 ] && [ -z "$(git status --porcelain)" ]; then echo "OK : HEAD = 71cce22ba7790f63a019cece67206baa9c667a77, aucune modification ($PWD)"; else echo "ARRÊT : HEAD = $(git rev-parse HEAD), $(git status --porcelain | wc -l) fichier(s) modifié(s) ou en trop"; fi
```

Ligne 2 : l'état de l'espace de sauvegarde (rien encore), puis les ports qu'il prendra.

```sh
sudo deploy/backup/storage/install.sh --check
```

```sh
ss -Htln | awk '{print $4}' | grep -cE ':(8443|8444|3001)$'
```

Ligne 3 : le pare-feu en dry-run (rien n'est modifié) : une seule ligne ajoutée, le reste de
latex-dev inchangé.

```sh
sudo deploy/backup/storage/firewall-8443.sh --dry-run
```

## 2. Depuis votre PC : le kit, vers les 4 serveurs

Ligne 4 : la CI de `main` doit être verte.

```sh
ssh latex-dev 'timeout -k 5 60 gh run list --workflow ci.yml --branch main --limit 1'
```

Ligne 5 : l'archive du kit `71cce22` sur latex-dev et son empreinte, puis la copie sur votre PC et
son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-71cce22.tar.gz 71cce22 deploy docker/texlive && sha256sum /tmp/integris-kit-71cce22.tar.gz'
```

```sh
scp latex-dev:/tmp/integris-kit-71cce22.tar.gz .
```

```sh
sha256sum integris-kit-71cce22.tar.gz
```

Ligne 6 : la copie sur les 4 serveurs (mot de passe demandé quatre fois).

```sh
scp integris-kit-71cce22.tar.gz prod1:
```

```sh
scp integris-kit-71cce22.tar.gz prod2:
```

```sh
scp integris-kit-71cce22.tar.gz prod3:
```

```sh
scp integris-kit-71cce22.tar.gz prod4:
```

**Attendu** : la même empreinte à la ligne 5, deux fois (archive de 175 738 octets, 103
fichiers) :

```
7e47dabee862bbbf28fddc533d8e579f2b21e76b8c17f8605d3bfca66612fd16
```

## 3. Sur chaque serveur : kit et contrôles en lecture seule

Dans l'ordre `prod2`, `prod1`, `prod3`, `prod4`. Ligne 7 : l'empreinte, puis l'extraction sûre
(elle ne touche ni à `secrets` ni à votre `inventory.env`).

```sh
echo "7e47dabee862bbbf28fddc533d8e579f2b21e76b8c17f8605d3bfca66612fd16  integris-kit-71cce22.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-71cce22.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 8 : restic présent, rien d'installé encore pour les sauvegardes, le nom de l'espace de
sauvegarde, la place libre.

```sh
restic version | cut -d' ' -f1-2; systemctl is-enabled integris-backup.timer 2>&1 | tail -1; sudo ls /opt/integris/deploy/secrets/backup.env 2>&1 | tail -1; getent hosts backup.latex.internal; df -BG --output=avail /srv | tail -1
```

## 4. POINT D'ARRÊT : envoyez-moi la sortie des lignes 1 à 8

**Ne lancez pas la partie 5 avant mon accord.** Attendu en bref (détail en partie 11) : le
`OK : HEAD = …, aucune modification` ; `absent` partout et `0` port pris ; le dry-run du pare-feu avec une
seule ligne `+ … tcp dport 8443 accept …` et `TEST … OK` ; CI verte ; la même empreinte et
`103` fichiers sur les 4 serveurs ; `restic 0.18…`, l'unité `integris-backup.timer` absente, `No such file`,
`172.16.0.224 backup.latex.internal`, la place libre.

## 5. latex-dev (vous) : l'espace de sauvegarde (après mon accord)

Ligne 9 : **l'installation** : serveurs REST (`rest-server` en ajout seul, TLS, sur
172.16.0.224:8443 ; `rest-admin` sur 127.0.0.1:8444), certificat auto-signé, contrôle de
fraîcheur chaque heure. Aucun mot de passe demandé. **Notez la ligne `BACKUP_CERT_SHA256=…`**.

```sh
sudo deploy/backup/storage/install.sh
```

Ligne 10 : **le compte de la rétention** (`integris-admin`) : son mot de passe, deux fois,
invisible.

```sh
sudo deploy/backup/storage/add-account.sh --admin
```

Ligne 11 : **le pare-feu** : gardez une seconde session SSH ouverte sur latex-dev. Après « Règle
appliquée », ouvrez une **nouvelle** session SSH depuis votre PC (`ssh latex-dev`) ; si elle
passe, revenez et tapez `oui` avant 2 minutes. Sans `oui`, les règles précédentes reviennent
seules.

```sh
sudo deploy/backup/storage/firewall-8443.sh
```

## 6. Les 4 serveurs : certificat épinglé, compte, chiffrement

Ligne 12 (PC) : le certificat **public** de latex-dev, vers votre PC puis vers les 4 serveurs.

```sh
scp latex-dev:/etc/integris-backup/tls/server.crt backup-server.crt
```

```sh
for s in prod2 prod1 prod3 prod4; do scp backup-server.crt "$s:"; done
```

Puis, **pour chaque serveur, dans l'ordre `prod2`, `prod1`, `prod3`, `prod4`**, les lignes 13
à 16.

Ligne 13 : le certificat épinglé ; remplacez `<empreinte>` par la valeur de `BACKUP_CERT_SHA256`
de la ligne 9.

```sh
sudo /opt/integris/deploy/backup/pin-cert.sh /home/debian/backup-server.crt <empreinte>
```

Ligne 14 : **le mot de passe de chiffrement** (restic, deux fois, invisible, le même sur les
4 serveurs), puis la sauvegarde de chaque nuit programmée. Copiez la ligne
`integris-<rôle>:$2y$…` affichée (un hachage, pas un secret).

```sh
sudo /opt/integris/deploy/backup/setup.sh
```

Ligne 15 (latex-dev, vous) : collez cette ligne quand elle est demandée.

```sh
sudo deploy/backup/storage/add-account.sh
```

Ligne 16 (de retour sur le serveur) : **le cloisonnement des dépôts**. Le mot de passe de
chiffrement est le même sur les 4 serveurs : c'est `--private-repos` du serveur REST qui empêche,
par exemple, compilation-1 de lire la sauvegarde de la base. Avec le compte du serveur, en TLS
vérifié par le certificat épinglé : son propre dépôt répond (`404` avant la première sauvegarde,
`200` ensuite), chacun des trois autres est refusé (`401` ou `403`), et sans compte, `401`.

```sh
sudo /opt/integris/deploy/backup/check-access.sh
```

## 7. Premières sauvegardes et test de restauration

Ligne 17 : la première sauvegarde, à la main, **data-latex d'abord** (`prod2`), puis `prod1`,
`prod3`, `prod4`.

```sh
sudo /opt/integris/deploy/backup/backup.sh
```

Ligne 18 (data-latex, `prod2`) : **le vrai test de restauration**, juste après : la dernière
sauvegarde restaurée dans un dossier temporaire, la base chargée dans un PostgreSQL jetable
**sans réseau**, comptes, projets et paiements comparés à la production (identiques), le nombre
d'objets par bucket, et un fichier MinIO (la première facture) comparé à l'original. Tout est
effacé à la fin ; la production n'est que lue.

```sh
sudo /opt/integris/deploy/backup/restore-test.sh
```

Ligne 19 (app-latex, `prod1`) : la même chose pour ses réglages (chaque fichier restauré
comparé à celui en place).

```sh
sudo /opt/integris/deploy/backup/restore-test.sh
```

Ligne 20 (latex-dev, vous) : les 4 dépôts ont reçu leur sauvegarde.

```sh
sudo /opt/integris-backup/freshness.sh
```

## 8. La rétention, depuis votre PC

7 quotidiennes, 4 hebdomadaires, 6 mensuelles ; `forget --prune` puis `check
--read-data-subset=5%` sur chacun des 4 dépôts. Elle passe par un tunnel SSH vers `rest-admin`
(boucle locale de latex-dev) : les serveurs, eux, ne peuvent rien supprimer. Le déchiffrement se
fait sur votre PC. À relancer **chaque semaine** (par exemple le lundi).

Ligne 21 (PC) : le script, tiré de l'archive du kit.

```sh
tar -xzf integris-kit-71cce22.tar.gz deploy/backup/storage/prune.sh && sha256sum deploy/backup/storage/prune.sh
```

Ligne 22 (PC) : d'abord un essai (rien n'est supprimé) ; il demande le compte `integris-admin`,
son mot de passe, puis le mot de passe de chiffrement.

```sh
bash deploy/backup/storage/prune.sh latex-dev --dry-run
```

Ligne 23 (PC) : **la commande de chaque semaine**.

```sh
bash deploy/backup/storage/prune.sh latex-dev
```

### Poste d'administration : agent SSH de latex-dev

Sur votre PC, l'agent de GNOME refuse de signer pour la clé de latex-dev. Depuis le
3 décembre 2026, latex-dev passe par **son propre agent**, déclaré dans le bloc
`Host latex-dev` de `~/.ssh/config` (une ligne ajoutée, le reste du bloc ne change pas) :

```
Host latex-dev
    IdentityAgent ~/.ssh/latex-agent.sock
```

Tout ce qui passe par `latex-dev` l'utilise : la rétention (lignes 22 et 23), le tunnel
d'Uptime Kuma (ligne 26), `ssh latex-dev`. Les serveurs de production (`prod1` à `prod4`) ne
changent pas.

**Chaque semaine**, depuis le dossier où la ligne 21 a extrait `prune.sh`, une commande à la
fois :

Ligne 23a (PC) : lance l'agent de latex-dev s'il ne tourne pas (aucun mot de passe demandé).

```sh
S=~/.ssh/latex-agent.sock; SSH_AUTH_SOCK=$S timeout -k 5 10 ssh-add -l >/dev/null 2>&1; r=$?; if [ "$r" -eq 2 ]; then rm -f -- "${S:?}" && timeout -k 5 10 ssh-agent -a "$S" >/dev/null && echo "agent de latex-dev lancé : $S"; else echo "agent de latex-dev déjà actif : $S"; fi
```

Ligne 23b (PC) : y charge la clé de latex-dev pour 2 heures (phrase de passe demandée, si la clé
en a une). Remplacez `<clé de latex-dev>` par le fichier de la ligne `IdentityFile` de votre bloc
`Host latex-dev` ; si `ssh-add -l` de la ligne suivante la montre déjà, sautez cette ligne.

```sh
SSH_AUTH_SOCK=~/.ssh/latex-agent.sock timeout --foreground -k 5 120 ssh-add -t 2h <clé de latex-dev> && SSH_AUTH_SOCK=~/.ssh/latex-agent.sock ssh-add -l
```

Ligne 23c (PC) : la rétention elle-même (comptes et mots de passe demandés par le script).

```sh
timeout -k 5 10 ssh -o BatchMode=yes latex-dev true && echo "SSH latex-dev : OK" && bash deploy/backup/storage/prune.sh latex-dev
```

Attendu : `agent de latex-dev lancé` (ou `déjà actif`), l'empreinte de la clé, `SSH latex-dev :
OK`, puis la sortie de la ligne 23. `BatchMode=yes` échoue au lieu de demander quoi que ce soit :
si la ligne 23c s'arrête avant `OK`, la clé n'est pas dans l'agent (ligne 23b).

## 9. Supervision

### 9.1 Uptime Kuma (latex-dev, vous)

Ligne 24 : l'installation (image épinglée, interface sur la boucle locale seulement).

```sh
sudo install -d -m 0755 /opt/integris-monitoring && sudo install -m 0644 deploy/monitoring/compose.yml /opt/integris-monitoring/ && sudo timeout -k 10 600 docker compose --project-directory /opt/integris-monitoring up -d && ss -Htln | awk '{print $4}' | grep ':3001$'
```

Ligne 25 : le chemin vers app-latex par son adresse privée, sous son vrai nom (certificat
vérifié).

```sh
sudo timeout -k 5 30 docker compose --project-directory /opt/integris-monitoring exec uptime-kuma getent hosts latex.integriscloud.com; curl -sS -o /dev/null -w '%{http_code}\n' --max-time 15 --resolve latex.integriscloud.com:443:172.16.0.220 https://latex.integriscloud.com/healthz
```

Ligne 26 (PC) : le tunnel SSH, laissé ouvert, puis http://127.0.0.1:3001 dans votre
navigateur. Au premier accès, **créez le compte administrateur** (mot de passe dans votre
gestionnaire).

```sh
ssh -N -L 3001:127.0.0.1:3001 latex-dev
```

Ligne 27 (navigateur) : les sondes de `deploy/monitoring/uptime-kuma.md` (« Sondes à créer ») :
Site, Web, **API, base et workers** (Json Query `status = "ok" and workers >= 1`, condition `==`,
valeur `true`), Sauvegarde de data-latex, **Sauvegardes des 4 serveurs** (type **Push**,
intervalle de battement 3900 s), Domaine des fichiers, Certificats. Copiez l'URL de la sonde
Push (`http://127.0.0.1:3001/api/push/…`).

Ligne 28 (latex-dev) : l'URL de la sonde Push, collée quand elle est demandée ; un premier
contrôle part aussitôt.

```sh
sudo deploy/backup/storage/install.sh --kuma-push
```

Ligne 29 (navigateur) : **les alertes, par Telegram**. _Paramètres → Notifications →
Configurer une notification_ :

1. _Type de notification_ : **Telegram** ; _Nom convivial_ : le nom de votre bot.
2. _Jeton du bot_ : collez-le vous-même depuis votre gestionnaire de mots de passe (il reste
   dans la base d'Uptime Kuma sur latex-dev, comme un mot de passe ; il ne passe ni par Git, ni
   par un fichier, ni par une commande).
3. _ID du chat_ : cliquez sur **Obtenir automatiquement** (le `/start` envoyé au bot doit
   précéder ce clic) ; pour un groupe, l'identifiant commence par `-`.
4. Cochez **Activé par défaut** et **Appliquer à toutes les sondes existantes**, puis
   **Tester** : le message d'essai doit arriver dans Telegram. Enregistrez.

Aucune alerte par e-mail ne part de latex-dev : les e-mails d'alerte viennent de la
surveillance externe (partie 9.2), qui les envoie elle-même.

### 9.2 Surveillance externe : UptimeRobot, offre gratuite

Elle voit le chemin public (DNS, hébergeur, Internet), qu'Uptime Kuma ne voit pas, et c'est
elle qui envoie les alertes par **e-mail**, depuis ses propres serveurs. Ses
conditions actuelles autorisent l'usage commercial de l'offre gratuite : vérifiez-le à
l'inscription.

1. https://uptimerobot.com → _Register for FREE_ : votre adresse e-mail, un mot de passe (dans
   votre gestionnaire), puis le lien de confirmation reçu par e-mail. Activez l'authentification
   à deux facteurs (_My Settings_).
2. _+ New monitor_ → type **Keyword** ; _Friendly name_ `Integris LaTeX – site` ; URL
   `https://latex.integriscloud.com/fr` ; _Keyword_ `Integris LaTeX`, alerte quand le mot-clé
   **n'existe pas** ; intervalle 5 minutes ; contact d'alerte : votre e-mail → _Create monitor_.
3. Même chose, type **Keyword** : `Integris LaTeX – API`,
   `https://latex.integriscloud.com/api/health/ready`, mot-clé `"status":"ok"` (n'existe pas →
   alerte).
4. Type **HTTP(s)** : `Integris LaTeX – web`, `https://latex.integriscloud.com/healthz`.
5. Vérifiez que les trois passent au vert (« Up ») dans les 5 minutes.

## 10. Vérifications finales

Ligne 30 (latex-dev) : l'espace de sauvegarde complet.

```sh
sudo deploy/backup/storage/install.sh --check
```

Ligne 31 (chaque serveur) : la prochaine sauvegarde programmée et le dernier résultat.

```sh
systemctl list-timers integris-backup.timer --no-pager | sed -n 2p; cat /var/lib/integris-backup/last.json
```

Ligne 32 (PC) : la sauvegarde de data-latex vue par l'API.

```sh
curl -sS --max-time 15 https://latex.integriscloud.com/api/health/backup
```

Ligne 33 : **le lendemain matin** (après 02:45 UTC), les lignes 30 et 31 à nouveau : les
sauvegardes de la nuit sont arrivées seules, et la sonde Push est verte.

## 11. Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                     | Arrêtez-vous si…                                                                                                                                                                           |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | `OK : HEAD = 71cce22ba7790f63a019cece67206baa9c667a77, aucune modification (/home/debian/integris-kit-71cce22)`                                                                                                                                                                                                             | `ARRÊT : …` : n'allez pas plus loin                                                                                                                                                        |
| 2     | `absent` pour chaque élément, aucun compte, rien en écoute ; puis `0`                                                                                                                                                                                                                                                       | un port déjà pris                                                                                                                                                                          |
| 3     | une seule ligne `+ ip saddr 172.16.0.220-172.16.0.223 tcp dport 8443 accept …`, `TEST syntaxe … OK`, `TEST portée … OK`, `--dry-run : rien n'a été modifié`                                                                                                                                                                 | une ligne retirée ; une `ERREUR`                                                                                                                                                           |
| 4     | `completed success`                                                                                                                                                                                                                                                                                                         | une CI rouge ou en cours                                                                                                                                                                   |
| 5     | deux fois `7e47dabee862bbbf…`                                                                                                                                                                                                                                                                                               | une autre empreinte                                                                                                                                                                        |
| 7     | `OK`, puis `103` (sur chacun des 4)                                                                                                                                                                                                                                                                                         | `FAILED` ; un autre nombre                                                                                                                                                                 |
| 8     | `restic 0.18.0` ; `not-found` (pas encore de minuteur) ; `No such file or directory` ; `172.16.0.224 backup.latex.internal` ; la place libre                                                                                                                                                                                | pas de `backup.latex.internal`                                                                                                                                                             |
| 9     | `DNS:backup.latex.internal, IP Address:172.16.0.224`, la ligne `BACKUP_CERT_SHA256=…`, `rest-server Up`, `rest-admin Up`, en écoute `172.16.0.224:8443 127.0.0.1:8444`, `TEST cloisonnement : rest-server lancé avec --private-repos et --append-only : OK`, `TEST sans compte : HTTP 401`, contrôle de fraîcheur `enabled` | une autre adresse en écoute                                                                                                                                                                |
| 10    | `Compte de la rétention : integris-admin`                                                                                                                                                                                                                                                                                   | —                                                                                                                                                                                          |
| 11    | une seule ligne ajoutée, la nouvelle session SSH passe, `oui`, `tables inchangées`, les règles `22, 80, 443` et `8443`, `test-latex (Nginx local) : HTTP 200` (ou 307), `Pare-feu de latex-dev : 8443 ouvert …`                                                                                                             | la nouvelle session ne passe pas : ne tapez rien, l'ancien pare-feu revient dans les 2 minutes                                                                                             |
| 13    | le sujet `CN=backup.latex.internal`, `Certificat … épinglé`, copie effacée                                                                                                                                                                                                                                                  | `n'a pas l'empreinte épinglée` : arrêtez-vous                                                                                                                                              |
| 14    | `écrits`, une ligne `integris-<rôle>:$2y$…`, `Sauvegarde de chaque nuit programmée à 02:30` (data), `02:35` (app), `02:40` (compile1), `02:45` (compile2)                                                                                                                                                                   | —                                                                                                                                                                                          |
| 15    | `Compte integris-<rôle> enregistré`, la liste des comptes qui s'allonge                                                                                                                                                                                                                                                     | `ligne invalide`                                                                                                                                                                           |
| 16    | `son dépôt … HTTP 404 OK` (200 après la ligne 17), six lignes `integris-… : refusé … HTTP 401 OK` (ou 403), `sans compte … HTTP 401 OK`, `Cloisonnement conforme` ; **le test que vous attendez sur compilation-1** : `integris-compile1 → dépôt integris-data : refusé … HTTP 401 OK`                                      | un `ÉCHEC` (un dépôt d'un autre serveur répond `200` ou `404`) : ne lancez aucune sauvegarde ; `aucune réponse` : sur latex-dev, `sudo tcpdump -ni any tcp port 8443 -c 3` pendant le test |
| 17    | data : `dump vérifié : N tables`, les objets des 4 buckets, `created restic repository`, `snapshot … saved`, `no errors were found`, `Sauvegarde terminée.` ; les autres : `réglages de <rôle>`, puis les mêmes lignes restic                                                                                               | une `ERREUR`                                                                                                                                                                               |
| 18    | les mêmes nombres sur `Base restaurée` et `Production`, `comptes (…), projets (…) et paiements (…) identiques`, `fichier MinIO receipts/… : restauré identique à l'original`, `Test de restauration : OK`                                                                                                                   | `différents` : relancez les lignes 17 et 18 (une activité entre les deux) ; puis signalez-le                                                                                               |
| 19    | `N fichiers de réglages restaurés, 0 modifiés depuis`, `Test de restauration : OK`                                                                                                                                                                                                                                          | `ÉCHEC`                                                                                                                                                                                    |
| 20    | `4 sauvegardes de moins de 26 h`                                                                                                                                                                                                                                                                                            | un dépôt `aucune`                                                                                                                                                                          |
| 21    | le script extrait et son empreinte                                                                                                                                                                                                                                                                                          | —                                                                                                                                                                                          |
| 22    | pour chacun des 4 dépôts, l'essai de `forget` (rien à supprimer au début) et les instantanés                                                                                                                                                                                                                                | `pas encore de dépôt … ou mot de passe différent`                                                                                                                                          |
| 23    | `forget` et `prune`, puis `no errors were found` pour chacun des 4                                                                                                                                                                                                                                                          | une erreur de `check`                                                                                                                                                                      |
| 24    | `127.0.0.1:3001` seulement                                                                                                                                                                                                                                                                                                  | `0.0.0.0:3001`                                                                                                                                                                             |
| 25    | `172.16.0.220 latex.integriscloud.com`, puis `200`                                                                                                                                                                                                                                                                          | un délai : le pare-feu d'app-latex n'accepte latex-dev que sur 443                                                                                                                         |
| 28    | `enregistrée dans /etc/integris-backup/kuma-push.url (600)`, `4 sauvegardes de moins de 26 h` ; la sonde Push passe au vert                                                                                                                                                                                                 | `Uptime Kuma injoignable`                                                                                                                                                                  |
| 29    | le message d'essai reçu dans Telegram ; la notification appliquée aux 7 sondes                                                                                                                                                                                                                                              | aucun message : vérifiez le `/start` envoyé au bot et l'ID du chat                                                                                                                         |
| 30    | 4 comptes de serveurs, `integris-admin`, `172.16.0.224:8443 127.0.0.1:8444`, `pare-feu 8443 : 1 règle(s)`, `TEST cloisonnement … OK`, `TEST sans compte : HTTP 401`, `"ok":true` pour les 4 dépôts                                                                                                                          | un dépôt `"ok":false`                                                                                                                                                                      |
| 31    | la prochaine exécution à l'heure du serveur, `{"ok":true,…}`                                                                                                                                                                                                                                                                | `"ok":false` (journal : `journalctl -u integris-backup --since today`)                                                                                                                     |
| 32    | `{"status":"ok","finishedAt":"…"}`                                                                                                                                                                                                                                                                                          | `missing`                                                                                                                                                                                  |

## Ensuite

Le premier testeur peut être invité (code d'invitation au back-office). La copie de travail du
kit sur latex-dev peut rester (elle sert aux prochaines commandes de latex-dev) ; pour la
retirer un jour : `git -C ~/integris-latex worktree remove ~/integris-kit-71cce22`. Chaque semaine : la
lignes 23a à 23c (agent SSH de latex-dev, puis rétention). Chaque mois : la ligne 18 (test de restauration). **Avant la fin de la
bêta** : déplacer les sauvegardes vers un stockage séparé de l'hébergeur (deploy/README.md 3.5).
