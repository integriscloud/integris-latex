# Étape 6 : certificat interne et services de data-latex (PostgreSQL, Redis, MinIO)

> **Suite :** le lancement s'est arrêté au `TEST écoute` (boucle locale de MinIO). La reprise, avec
> les droits des secrets resserrés, est dans `deploy/ETAPE-6bis-data-latex.md`, qui remplace la
> partie 5 et la suite de ce document.

Même modèle que les étapes 4 et 5 : kit, dry-run, **point d'arrêt**, vrai lancement,
vérifications. Puis le premier bundle chiffré va de data-latex à app-latex par votre PC, et
app-latex vérifie chaque compte contre data-latex sans rien installer. Le kit est celui du commit
`73bfa27`.

latex-dev ne se connecte jamais à la production et ne voit jamais un secret : tout passe par
votre PC (`ssh prod2` pour data-latex, `ssh prod1` pour app-latex).

## 0. Ce que fait `data/setup-data.sh`, et la règle des secrets

**Règle absolue : chaque secret est généré sur data-latex, par le script.** Jamais sur latex-dev,
jamais dans Git, jamais affiché. Vous ne tapez qu'une chose, avec `read -s` (invisible) : la
**phrase de passe des bundles**, deux fois. Choisissez-la avant de commencer (20 caractères au
moins), mettez-la dans votre gestionnaire de mots de passe : vous la retaperez sur app-latex et
sur les deux workers.

Dans l'ordre, sur data-latex :

1. **Certificat interne** : une autorité éphémère, limitée à `data.latex.internal` et
   172.16.0.221, signe le certificat de PostgreSQL, Redis et MinIO (825 jours), puis sa clé, qui
   n'a existé qu'en mémoire (`/run`), est **détruite** : personne ne peut plus signer de
   certificat. Son certificat public part dans les bundles (décision du 2 décembre 2026,
   docs/spec.md : elle remplace l'autorité gardée sur le poste).
2. **Secrets** : mots de passe PostgreSQL (`postgres`, qui ne sort jamais de data-latex ;
   `integris_owner` pour les migrations ; `integris_app` pour l'API), un utilisateur Redis par
   service (`health`, `api`, `worker`, `collab` ; `default` coupé), une clé MinIO par service
   (`integris-api`, `integris-worker`, `integris-backup`) et le compte root de MinIO, qui ne
   quitte pas data-latex. Fichiers root 600 dans `/opt/integris/deploy/secrets`.
3. **Deux bundles chiffrés** dans `/home/debian` : `app.bundle.gpg` (pour app-latex :
   `integris_app`, `integris_owner`, Redis `api` et `collab`, clé `integris-api`) et
   `compile.bundle.gpg` (pour les workers : Redis `worker`, clé `integris-worker`), chacun avec
   le certificat de l'autorité. Chiffrement gpg symétrique AES-256, la phrase de passe passant par
   un tube, jamais par la ligne de commande ni le disque. Seuls leurs SHA-256 sont affichés.
4. **PostgreSQL 18, Redis 8 et MinIO**, images **épinglées par empreinte**, en réseau hôte, sur
   **172.16.0.221 seulement**.
5. **MinIO** : buckets (aucun public), politiques et clés.
6. **Tests** : ports d'écoute, TLS vérifié par l'autorité, refus sans TLS, plafonds de mémoire.

**Comment les secrets iront ensuite aux autres serveurs** (partie 5, puis les étapes suivantes) :
chaque bundle passe de data-latex à votre PC, puis du PC au serveur de destination, **chiffré**,
avec son SHA-256 comparé aux trois bouts. Sur la destination, `gen-secrets.sh <rôle> --bundle …`
demande la phrase de passe, déchiffre **en mémoire**, écrit les fichiers du rôle (root 600) et le
certificat de l'autorité, puis **efface le bundle**. Une phrase de passe fausse n'écrit rien.
`app.bundle.gpg` va sur app-latex (`prod1`) ; `compile.bundle.gpg` ira sur compilation-1 et
compilation-2 (`prod3`, `prod4`). Une fois les trois servis, vous effacez la copie sur votre PC et
les bundles de data-latex. Testé en conteneur et sur un banc : aucun des 11 secrets n'apparaît
dans la sortie, le bon secret est restitué à l'arrivée, une phrase fausse est refusée.

### Mémoire prévue sur data-latex (3,8 Go et 4 Go de swap)

| Service    | Plafond       | Réglages                                                                                     |
| ---------- | ------------- | -------------------------------------------------------------------------------------------- |
| PostgreSQL | 1 400 Mio     | `shared_buffers` 384 Mo, `work_mem` 8 Mo, 60 connexions au plus                              |
| Redis      | 640 Mio       | données plafonnées à 384 Mo (`maxmemory`), le reste pour la réécriture de l'AOF              |
| MinIO      | 1 024 Mio     | `GOMEMLIMIT` 800 Mio                                                                         |
| **Total**  | **3 064 Mio** | le reste (environ 0,75 Go) au système, à Docker et aux sauvegardes ; 4 Go de swap en secours |

Au repos sur le banc : PostgreSQL environ 105 Mio, Redis environ 27 Mio, MinIO environ 440 Mio.

## 1. Depuis votre PC : l'archive

Ligne 1 : fabrique l'archive du commit `73bfa27` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-73bfa27.tar.gz 73bfa27 deploy docker/texlive && sha256sum /tmp/integris-kit-73bfa27.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-73bfa27.tar.gz .
```

Ligne 3 : son empreinte sur votre PC.

```sh
sha256sum integris-kit-73bfa27.tar.gz
```

Ligne 4 : la copie sur data-latex. Mot de passe demandé.

```sh
scp integris-kit-73bfa27.tar.gz prod2:
```

Ligne 5 : son empreinte sur data-latex. Mot de passe demandé.

```sh
ssh prod2 'sha256sum integris-kit-73bfa27.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 117 090 octets, 81 fichiers) :

```
b2226e838f2f8ff62830ba0632c7d1ff0a05546e9ce053f06fa2a3d5de09b5e4
```

## 2. Terminal A (`ssh prod2`) : kit, état, dry-run

Ligne 6a : vérifie l'empreinte sur le serveur.

```sh
echo "b2226e838f2f8ff62830ba0632c7d1ff0a05546e9ce053f06fa2a3d5de09b5e4  integris-kit-73bfa27.tar.gz" | sha256sum -c -
```

Ligne 6b : extrait le kit par-dessus l'ancien, retire les anciens scripts de l'autorité
(`ca/`, remplacés par `data/make-tls.sh`), remet les droits, compte les fichiers, puis vérifie
que l'inventaire n'a pas changé.

```sh
sudo tar -xzf integris-kit-73bfa27.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 7 : l'état avant (rien ne tourne, aucun secret, pare-feu en place).

```sh
sudo docker ps --format '{{.Names}}' | wc -l; sudo ls /opt/integris/deploy/secrets; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'; sudo nft list tables; free -m | sed -n 1,3p
```

Ligne 8 : **le dry-run** et son code de sortie.

```sh
sudo /opt/integris/deploy/data/setup-data.sh --dry-run > ~/setup-data-dry-run.txt 2>&1; echo "code de sortie : $?"
```

Ligne 9 : ses tests et le plan.

```sh
sed 's/\x1b\[[0-9;]*m//g' ~/setup-data-dry-run.txt
```

## 3. POINT D'ARRÊT : envoyez-moi la sortie des lignes 6b à 9

**Ne lancez pas la partie 4 avant mon accord.** Attendu en bref (détail en partie 7) : `81`,
`inventaire identique`, aucun conteneur, aucun secret, le code 0, sept `TEST … : OK`, le plan en
six points.

## 4. Le vrai lancement (après mon accord), terminal A

Ligne 10 : le lancement, avec le journal dans `~/setup-data.log` (il ne contient aucun secret :
la phrase de passe est tapée sans écho et n'est jamais écrite).

```sh
sudo /opt/integris/deploy/data/setup-data.sh 2>&1 | tee ~/setup-data.log
```

1. Les sept `TEST … : OK`, le plan, puis `Tapez « oui » pour continuer :` → `oui`.
2. `1. Certificat interne` : `autorité éphémère créée, certificat signé, clé de l'autorité
détruite`, le sujet `CN=data.latex.internal`, `DNS:data.latex.internal, IP
Address:172.16.0.221` et la date de fin.
3. `2 et 3. Secrets et bundles` : les fichiers écrits, puis
   `Choisissez la phrase de passe des bundles` : tapez-la (rien ne s'affiche), Entrée, puis
   `Encore une fois :`, retapez-la. Puis les SHA-256 des deux bundles et de l'autorité.
   **Notez ces trois SHA-256.**
4. `4. PostgreSQL, Redis et MinIO` : le téléchargement des images (quelques minutes), puis
   `minio=healthy postgres=healthy redis=healthy`.
5. `5. MinIO` : trois lignes `enabled integris-api / integris-backup / integris-worker`, puis
   `MinIO prêt`.
6. `6. Vérifications` : `TEST écoute`, `TEST TLS`, `TEST sans TLS`, `TEST mémoire` et l'usage
   mémoire de chaque conteneur, puis `Terminé` et les trois SHA-256 de nouveau.

Une `ERREUR` : notez-la, ne relancez pas, envoyez-moi `~/setup-data.log`. Relancer plus tard ne
régénère rien de ce qui existe (secrets, certificat, bundles).

## 5. Vérifications sur data-latex (terminal A)

Ligne 11 : **juste après la ligne 10**, le code de sortie et les lignes à relire.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|healthy|enabled|conformes|SHA-256|Terminé' ~/setup-data.log
```

Ligne 12 : les services, leurs adresses d'écoute et leur mémoire.

```sh
sudo /opt/integris/deploy/ops/dc ps --format '{{.Service}} {{.Status}}'; sudo ss -tlnp | grep -E ':(5432|6379|9000|9001)\b' | awk '{print $4}'; sudo docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'
```

Ligne 13 : latex-dev refusé (compteur de la règle, jamais par une connexion depuis latex-dev),
rien d'autre n'entre que la matrice.

```sh
sudo nft list chain inet integris input | grep '@isolated'; sudo nft list chain inet integris role_isolated | grep -c accept; sudo nft list chain inet integris role_input | grep accept
```

Ligne 14 : les secrets (noms et droits seulement, jamais le contenu), les bundles, et l'absence
de clé d'autorité.

```sh
sudo ls -l /opt/integris/deploy/secrets /opt/integris/deploy/secrets/tls; ls -l ~/app.bundle.gpg ~/compile.bundle.gpg; sha256sum ~/app.bundle.gpg ~/compile.bundle.gpg; sudo find / -xdev -name ca.key 2>/dev/null | wc -l; ls /run | grep -c integris-ca
```

## 6. Le bundle d'app-latex, par votre PC, puis le test d'accès depuis app-latex

Depuis votre PC, une ligne à la fois (mot de passe demandé pour chaque `scp` et `ssh`).

Ligne 15 : data-latex → PC.

```sh
scp prod2:app.bundle.gpg .
```

Ligne 16 : son SHA-256 sur le PC.

```sh
sha256sum app.bundle.gpg
```

Ligne 17 : PC → app-latex, avec le kit (le script de test est dans ce kit).

```sh
scp app.bundle.gpg integris-kit-73bfa27.tar.gz prod1:
```

Ligne 18 : les deux SHA-256 sur app-latex.

```sh
ssh prod1 'sha256sum app.bundle.gpg integris-kit-73bfa27.tar.gz'
```

Ligne 19 : la copie du PC n'est plus utile.

```sh
rm app.bundle.gpg
```

Puis `ssh prod1` (terminal A), une ligne à la fois :

Ligne 20a : vérifie l'empreinte sur le serveur.

```sh
echo "b2226e838f2f8ff62830ba0632c7d1ff0a05546e9ce053f06fa2a3d5de09b5e4  integris-kit-73bfa27.tar.gz" | sha256sum -c -
```

Ligne 20b : extrait le kit par-dessus l'ancien, retire les anciens scripts de l'autorité
(`ca/`, remplacés par `data/make-tls.sh`), remet les droits, compte les fichiers, puis vérifie
que l'inventaire n'a pas changé.

```sh
sudo tar -xzf integris-kit-73bfa27.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 21 : **le test d'accès**. Tapez la phrase de passe des bundles quand elle est demandée
(rien ne s'affiche). Le script télécharge les trois images de data-latex (épinglées), teste chaque
compte depuis app-latex, puis retire les images. Le bundle reste dans `/home/debian` pour
l'installation d'app-latex.

```sh
sudo /opt/integris/deploy/app/check-data-access.sh /home/debian/app.bundle.gpg
```

Ligne 22 : depuis app-latex, ce que le pare-feu ne laisse pas passer vers data-latex (la console
MinIO 9001, SSH 22).

```sh
for port in 9001 22; do timeout 5 bash -c "</dev/tcp/172.16.0.221/$port" 2>/dev/null && echo "$port : ouvert" || echo "$port : fermé"; done
```

## 7. Sortie attendue, et ce qui doit vous arrêter

| Ligne    | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Arrêtez-vous si…                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 5        | la même empreinte qu'aux lignes 1 et 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | une autre empreinte                                                                                                                        |
| 6a       | `integris-kit-73bfa27.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `FAILED`                                                                                                                                   |
| 6b       | `81` (les 81 fichiers du kit, moins le `.gitkeep` de `secrets` exclu du comptage, plus `inventory.env`), puis `inventaire identique`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | autre nombre ; une ligne `<` ou `>`                                                                                                        |
| 7        | `0` conteneur ; rien dans `secrets` (ligne vide) ; seulement `sshd` sur le port 22 ; `table inet integris` (et peut-être `table inet f2b-table`) ; environ 3 800 Mo de mémoire et 4 095 Mo de swap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | des conteneurs ou des secrets déjà là : signalez-le                                                                                        |
| 8        | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | autre code                                                                                                                                 |
| 9        | `ATTENTION` aucune ; sept lignes : `TEST services : postgres host, redis host, minio host ; aucun port publié ; PostgreSQL, Redis et MinIO sur DATA_IP seulement : OK` ; `TEST images : postgres:18@sha256:2ea8630df176…, redis:8@sha256:1f88291b4c57…, cgr.dev/chainguard/minio@sha256:7618b82bba99…, toutes épinglées par empreinte : OK` ; `TEST mémoire : plafonds PostgreSQL 1400 Mio, Redis 640 Mio, MinIO 1024 Mio = 3064 Mio sur … Mio, … Mio pour le système, swap de … Mio en secours : OK` ; `TEST PostgreSQL : TLS et scram-sha-256 seulement ; integris_app et integris_owner depuis 172.16.0.220, integris_owner depuis 172.16.0.221 ; superutilisateur par le socket local seulement : OK` ; `TEST Redis : TLS seulement (port 0) ; default coupé ; health (PING), api, worker (files bull:compile et bull:wizard-preview), collab (canal collab:events) : OK` ; `TEST MinIO : clés integris-api, integris-worker (compile-output et compile-cache seulement, rien sur projects), integris-backup ; root seulement sur ce serveur : OK` ; `TEST réseau Docker : … OK` ; puis le plan en six points et `--dry-run : rien n'a été modifié` | une `ERREUR` ; un `TEST` absent                                                                                                            |
| 10       | les six temps de la partie 4                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | une `ERREUR`                                                                                                                               |
| 11       | `code de sortie : 0` ; les sept `TEST` du kit, `minio=healthy postgres=healthy redis=healthy`, trois `enabled`, `ports d'écoute hors boucle locale : conformes au rôle data`, `TEST écoute : 5432, 6379, 9000 et 9001 sur 172.16.0.221 seulement (ni 127.0.0.1, ni 0.0.0.0) : OK`, `TEST TLS : … vérifié par l'autorité interne : OK`, `TEST sans TLS : PostgreSQL refuse (« no encryption »), Redis ne répond pas en clair : OK`, `TEST mémoire : plafonds appliqués … :`, `Terminé`, les SHA-256                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une `ATTENTION` ou une `ERREUR`                                                                                                            |
| 12       | `minio`, `postgres`, `redis` « Up … (healthy) » ; quatre lignes `172.16.0.221:5432`, `:6379`, `:9000`, `:9001` (aucune `0.0.0.0` ni `127.0.0.1`) ; trois conteneurs sous leur plafond (`… / 1.367GiB`, `… / 640MiB`, `… / 1GiB`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | une autre adresse d'écoute ; un service non `healthy`                                                                                      |
| 13       | `ip saddr @isolated jump role_isolated` et `ip saddr @isolated counter packets … drop` ; `0` (aucune exception pour latex-dev) ; les deux règles de `role_input` (5432, 6379, 9000 depuis 172.16.0.220 ; 6379, 9000 depuis 172.16.0.222 et .223)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | une autre règle `accept`                                                                                                                   |
| 14       | dans `secrets` : `minio.env`, `pg_hba.conf`, `postgres.env`, `redis`, `redis.env`, `release.env`, `seed.env`, `shared.env`, `tls`, tous en `-rw-------` (ou dossiers) ; dans `tls` : `ca.crt`, `minio`, `postgres`, `redis` ; les deux bundles `-rw------- debian`, avec les SHA-256 notés en partie 4 ; `0` et `0` (aucune clé d'autorité)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | un fichier lisible par d'autres (`-rw-r--r--` sur un `.env`) ; une clé d'autorité trouvée                                                  |
| 16 et 18 | le SHA-256 d'`app.bundle.gpg` noté en partie 4, identique aux trois bouts ; à la ligne 18, l'empreinte de l'archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | un SHA-256 différent : n'utilisez pas ce bundle                                                                                            |
| 20a, 20b | `OK` ; `81` et `inventaire identique`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | idem lignes 6a, 6b                                                                                                                         |
| 21       | le SHA-256 du bundle ; `autorité interne du bundle : SHA-256 …` (celui noté en partie 4) ; puis douze `OK` : PostgreSQL `integris_app` et `integris_owner` connectés en TLS, `integris_app` avec un mauvais mot de passe refusé, `postgres` refusé depuis app-latex ; Redis `api` (`ACL WHOAMI = api`), `api` avec un mauvais mot de passe refusé, `collab` `PING`, `collab` refusé en lecture, sans compte refusé ; MinIO `integris-api` lit `projects`, mauvaise clé refusée, `ops` non listable ; puis `Accès depuis app-latex conformes.`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | un `ÉCHEC` (la ligne dit pourquoi, sans aucun secret) ; `déchiffrement impossible` (phrase de passe fausse : rien n'a été écrit, relancez) |
| 22       | `9001 : fermé` et `22 : fermé`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `ouvert`                                                                                                                                   |

## Ensuite

Transmettez les sorties des lignes 11 à 14, 18, 21 et 22. Le bundle des workers
(`compile.bundle.gpg`) reste sur data-latex, chiffré, jusqu'à leur installation. L'étape suivante
installera app-latex (`gen-secrets.sh app --bundle`, valeurs de production, migrations, Nginx,
Let's Encrypt).
