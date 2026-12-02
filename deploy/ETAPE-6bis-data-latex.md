# Étape 6 bis : reprise de `setup-data.sh` sur data-latex (102.204.24.221, privé 172.16.0.221)

Le lancement de l'étape 6 s'est arrêté en partie 6 sur `TEST écoute` : MinIO écoute aussi sur
`127.0.0.1:9000` et `[::1]:9000`. Tout le reste était fait : certificat signé et clé de l'autorité
détruite, secrets et bundles écrits, services `healthy`, trois clés MinIO. Le kit du commit
`a6c5dc8` corrige :

1. **Écoute de MinIO** : MinIO ajoute toujours cette écoute en boucle locale pour son API, quoi
   que dise `--address`, et aucun réglage ne la retire (vérifié sur l'image épinglée : aucune
   variable `MINIO_*` ne la contrôle ; la console, elle, reste sur 172.16.0.221). Elle est
   **acceptée pour le port 9000 de MinIO seulement** : jamais `0.0.0.0` ni une autre adresse ;
   PostgreSQL, Redis et la console restent sur 172.16.0.221 seul (docs/spec.md). Elle n'est
   joignable que depuis data-latex lui-même, et MinIO y exige quand même TLS et une clé.
2. **Droits des secrets** : sous `/opt/integris/deploy/secrets`, dossiers `0700`, fichiers `0600`,
   **groupe root** partout (plus de groupe 999, qui est `systemd-journal` sur l'hôte),
   propriétaire root ou l'utilisateur du conteneur qui les lit (999 pour PostgreSQL et Redis,
   65532 pour MinIO, `tls/minio` compris). Seuls `tls/ca.crt` (public) et `.gitkeep` restent
   lisibles par d'autres. Nouveau `TEST droits` en partie 6. L'entrée de l'image Redis ne touche
   plus aux fichiers montés (`SKIP_FIX_PERMS`).
3. **Relance sûre** : rien n'est régénéré (secrets, certificat, bundles : mêmes empreintes, **pas
   de phrase de passe demandée**). Les droits existants sont corrigés, puis les services
   **redémarrent**, pour prouver qu'ils démarrent avec ces droits. Ensuite viennent les
   vérifications de la partie 6 et `Terminé`.

**Arrêt au point d'arrêt (première version de ce document, kit `c3955e0`)** : sa ligne d'extraction
faisait `chown -R root:root /opt/integris`, ce qui a donné **tous les secrets à root**. Les
services tournent encore (fichiers lus au démarrage), mais au redémarrage que la relance fait
exprès, PostgreSQL, Redis et MinIO n'auraient plus lu leurs clés privées, `pg_hba.conf` ni
`users.acl`. Reproduit sur le banc : PostgreSQL redémarre en boucle (« could not load server
certificate file "/tls/server.crt": Permission denied »), Redis et MinIO s'arrêtent. Ce kit
corrige :

4. **Propriétaires** : la relance remet sur **chaque** élément le propriétaire attendu, avant de
   redémarrer les services : 999 pour `tls/postgres`, `tls/redis`, `redis/` et `pg_hba.conf` (clés
   privées comprises), 65532 pour `tls/minio`, root pour le reste. Le `TEST droits` vérifie aussi
   ce propriétaire : une clé privée à root le fait échouer.
5. **Extraction du kit** (ici, dans les étapes 1 à 6 et le README) : elle ne touche plus jamais à
   `/opt/integris/deploy/secrets`.
   - `tar` l'exclut ;
   - `chown` et `chmod` le sautent (`find … -prune`) ;
   - seul le dossier lui-même est remis en `0700` root.

Banc reproduisant exactement l'état relevé (tout à root, vos modes) : 18 éléments corrigés,
`minio=healthy postgres=healthy redis=healthy` après redémarrage, `TEST droits : OK`.

Vérifié aussi sur un banc reproduisant l'état de data-latex (kit précédent, mêmes droits) :

- 19 éléments corrigés au premier passage, 0 au second ;
- 22 fichiers (secrets, certificats, bundles) aux empreintes identiques avant et après ;
- aucune question posée ;
- PostgreSQL, Redis et MinIO `healthy` au démarrage et après redémarrage avec les nouveaux droits.

Le test d'écoute accepte exactement la boucle locale de MinIO sur 9000. Il refuse `0.0.0.0`, une
autre adresse, et la boucle locale sur un autre port.

latex-dev ne se connecte jamais à la production ; tout passe par votre PC (`ssh prod2` pour
data-latex, `ssh prod1` pour app-latex). Une commande à la fois.

**Vos empreintes de l'étape 6**, qui ne doivent pas changer :

- `app.bundle.gpg` `91f5450f…cc70` et `compile.bundle.gpg` `6dd4c5f6…71c4` : SHA-256 des fichiers
  (`sha256sum`) ;
- autorité interne `04a6b159…6eea` : empreinte SHA-256 **du certificat** (`openssl x509
-fingerprint -sha256`, qui l'écrit `04:A6:B1:59:…:6E:EA`), comme l'affichent les scripts. Ce
  n'est pas le `sha256sum` du fichier `ca.crt` (`cbb96708…4d99`), qui porte aussi l'encodage PEM.

## 1. Depuis votre PC : l'archive

Ligne 1 : fabrique l'archive du commit `a6c5dc8` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-a6c5dc8.tar.gz a6c5dc8 deploy docker/texlive && sha256sum /tmp/integris-kit-a6c5dc8.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-a6c5dc8.tar.gz .
```

Ligne 3 : son empreinte sur votre PC.

```sh
sha256sum integris-kit-a6c5dc8.tar.gz
```

Ligne 4 : la copie sur data-latex. Mot de passe demandé.

```sh
scp integris-kit-a6c5dc8.tar.gz prod2:
```

Ligne 5 : son empreinte sur data-latex. Mot de passe demandé.

```sh
ssh prod2 'sha256sum integris-kit-a6c5dc8.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 129 996 octets, 83 fichiers) :

```
b079735696b2f23f702d66aad52e89eb89879f5454cde7da5ad032a201b24b72
```

## 2. Terminal A (`ssh prod2`) : kit, état actuel, dry-run

Ligne 6a : vérifie l'empreinte sur le serveur.

```sh
echo "b079735696b2f23f702d66aad52e89eb89879f5454cde7da5ad032a201b24b72  integris-kit-a6c5dc8.tar.gz" | sha256sum -c -
```

Ligne 6b : extrait le kit par-dessus l'ancien **sans jamais toucher à
`/opt/integris/deploy/secrets`** (`tar` l'exclut ; `chown` et `chmod` le sautent ; seul le dossier
lui-même est remis en `0700` root), retire les anciens scripts de l'autorité s'ils sont encore là
(`ca/`), compte les fichiers du kit (hors `secrets`), puis vérifie que l'inventaire n'a pas changé.

```sh
sudo tar -xzf integris-kit-a6c5dc8.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 7 : **avant** la relance, les SHA-256 des deux bundles, l'empreinte du certificat de
l'autorité (forme des scripts, sans deux-points), puis ce que le `TEST droits` reproche à l'état
actuel.

```sh
sha256sum ~/app.bundle.gpg ~/compile.bundle.gpg; sudo openssl x509 -in /opt/integris/deploy/secrets/tls/ca.crt -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr 'A-F' 'a-f'; sudo bash -c '. /opt/integris/deploy/common/lib.sh; secret_mode_problems'
```

Ligne 8 : **le dry-run** et son code de sortie.

```sh
sudo /opt/integris/deploy/data/setup-data.sh --dry-run > ~/setup-data-6bis-dry-run.txt 2>&1; echo "code de sortie : $?"
```

Ligne 9 : ses tests et le plan.

```sh
sed 's/\x1b\[[0-9;]*m//g' ~/setup-data-6bis-dry-run.txt
```

## 3. POINT D'ARRÊT : envoyez-moi la sortie des lignes 6b à 9

**Ne lancez pas la partie 4 avant mon accord.** Attendu en bref (détail en partie 7) : `83` et
`inventaire identique` ; vos trois empreintes ; une vingtaine d'éléments aux droits à corriger ;
le code 0 ; sept `TEST … : OK` ; un plan qui dit « déjà présent, gardé » pour le certificat, les
secrets et les bundles.

## 4. La relance (après mon accord), terminal A

Ligne 10 : la relance, avec le journal dans `~/setup-data-6bis.log`.

```sh
sudo /opt/integris/deploy/data/setup-data.sh 2>&1 | tee ~/setup-data-6bis.log
```

1. Les sept `TEST … : OK`, le plan (tout « gardé »), puis `Tapez « oui » pour continuer :` →
   `oui`.
2. `1. Certificat interne` : `certificats déjà présents … : gardés`.
3. `2 et 3. Secrets et bundles` : des lignes `existe déjà : inchangé`, `bundles déjà présents … :
gardés`, puis les trois SHA-256, **les mêmes qu'à l'étape 6**. **Aucune phrase de passe n'est
   demandée.** Si elle l'est, n'en tapez pas : faites `Ctrl+C` et signalez-le.
4. `Droits des secrets` : `… élément(s) corrigé(s)` et la liste des droits d'avant (modes,
   propriétaires, chemins : aucun contenu).
5. `4. PostgreSQL, Redis et MinIO` : Redis est recréé (sa configuration a changé), puis
   `droits corrigés : redémarrage des services…`, puis
   `minio=healthy postgres=healthy redis=healthy`.
6. `5. MinIO` : trois `enabled`, `MinIO prêt`.
7. `6. Vérifications` : `ports d'écoute … conformes`, le nouveau `TEST écoute`, `TEST droits`,
   `TEST TLS`, `TEST sans TLS`, `TEST mémoire` et l'usage, puis `Terminé` et les trois SHA-256.

Une `ERREUR` : notez-la, ne relancez pas, envoyez-moi `~/setup-data-6bis.log`.

## 5. Vérifications (terminal A)

Ligne 11 : **juste après la ligne 10**, le code de sortie et les lignes à relire.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|healthy|enabled|conformes|corrigé|redémarrage|phrase|SHA-256|Terminé' ~/setup-data-6bis.log
```

Ligne 12 : **après** la relance, les mêmes empreintes qu'en ligne 7, et plus rien à reprocher.

```sh
sha256sum ~/app.bundle.gpg ~/compile.bundle.gpg; sudo openssl x509 -in /opt/integris/deploy/secrets/tls/ca.crt -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr 'A-F' 'a-f'; sudo bash -c '. /opt/integris/deploy/common/lib.sh; secret_mode_problems'
```

Ligne 13 : l'arbre des secrets (droits, propriétaires, noms ; jamais le contenu).

```sh
sudo find /opt/integris/deploy/secrets -mindepth 1 -printf '%m %u:%g %P\n' | sort -k3
```

Ligne 14 : les services, leur heure de démarrage (redémarrés par la relance), leurs écoutes et
leur mémoire.

```sh
sudo /opt/integris/deploy/ops/dc ps --format '{{.Service}} {{.Status}}'; sudo docker inspect -f '{{.Name}} démarré {{.State.StartedAt}}' $(sudo /opt/integris/deploy/ops/dc ps -q); sudo ss -tlnp | grep -E ':(5432|6379|9000|9001)\b' | awk '{print $4, $6}' | sed 's/,pid=[0-9]*,fd=[0-9]*//'; sudo docker stats --no-stream --format '{{.Name}} {{.MemUsage}}'
```

Ligne 15 : latex-dev refusé (compteur de la règle, jamais une connexion depuis latex-dev) et
aucune clé d'autorité.

```sh
sudo nft list chain inet integris input | grep '@isolated'; sudo nft list chain inet integris role_isolated | grep -c accept; sudo find / -xdev -name ca.key 2>/dev/null | wc -l
```

## 6. Le bundle d'app-latex et le test d'accès (après mon accord sur la partie 5)

C'est la partie 6 de l'étape 6, avec ce kit. Depuis votre PC, une ligne à la fois.

Ligne 16 : data-latex → PC.

```sh
scp prod2:app.bundle.gpg .
```

Ligne 17 : son SHA-256 sur le PC.

```sh
sha256sum app.bundle.gpg
```

Ligne 18 : PC → app-latex, avec le kit.

```sh
scp app.bundle.gpg integris-kit-a6c5dc8.tar.gz prod1:
```

Ligne 19 : les deux empreintes sur app-latex.

```sh
ssh prod1 'sha256sum app.bundle.gpg integris-kit-a6c5dc8.tar.gz'
```

Ligne 20 : la copie du PC n'est plus utile.

```sh
rm app.bundle.gpg
```

Puis `ssh prod1` (terminal A) :

Ligne 21a : vérifie l'empreinte sur le serveur.

```sh
echo "b079735696b2f23f702d66aad52e89eb89879f5454cde7da5ad032a201b24b72  integris-kit-a6c5dc8.tar.gz" | sha256sum -c -
```

Ligne 21b : extrait le kit par-dessus l'ancien **sans jamais toucher à
`/opt/integris/deploy/secrets`** (`tar` l'exclut ; `chown` et `chmod` le sautent ; seul le dossier
lui-même est remis en `0700` root), retire les anciens scripts de l'autorité s'ils sont encore là
(`ca/`), compte les fichiers du kit (hors `secrets`), puis vérifie que l'inventaire n'a pas changé.

```sh
sudo tar -xzf integris-kit-a6c5dc8.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 22 : **le test d'accès**. Tapez la phrase de passe des bundles quand elle est demandée (rien
ne s'affiche). Le bundle reste dans `/home/debian` pour l'installation d'app-latex.

```sh
sudo /opt/integris/deploy/app/check-data-access.sh /home/debian/app.bundle.gpg
```

Ligne 23 : depuis app-latex, ce que le pare-feu ne laisse pas passer vers data-latex.

```sh
for port in 9001 22; do timeout 5 bash -c "</dev/tcp/172.16.0.221/$port" 2>/dev/null && echo "$port : ouvert" || echo "$port : fermé"; done
```

## 7. Sortie attendue, et ce qui doit vous arrêter

| Ligne    | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Arrêtez-vous si…                                                                                                          |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 5        | la même empreinte qu'aux lignes 1 et 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | une autre empreinte                                                                                                       |
| 6a       | `integris-kit-a6c5dc8.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `FAILED`                                                                                                                  |
| 6b       | `83` (les 83 fichiers de l'archive, moins le `.gitkeep` de `secrets`, que l'extraction exclut désormais, plus `inventory.env`), puis `inventaire identique`                                                                                                                                                                                                                                                                                                                                                                                                                                             | autre nombre ; une ligne `<` ou `>`                                                                                       |
| 7        | `91f5450f…cc70  /home/debian/app.bundle.gpg`, `6dd4c5f6…71c4  /home/debian/compile.bundle.gpg`, puis `04a6b159…6eea` (le certificat de l'autorité) ; puis la liste de ce qui ne va pas, une ligne par élément : `(propriétaire attendu 999)` pour `pg_hba.conf`, `redis`, `redis/…`, `tls/postgres…`, `tls/redis…` ; `(propriétaire attendu 65532)` pour `tls/minio…` ; `(accessible au groupe ou aux autres)` pour les dossiers en `755` ou `750` et les `.crt` en `644` (sauf `tls/ca.crt`)                                                                                                           | une autre empreinte : signalez-le avant tout                                                                              |
| 8        | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | autre code                                                                                                                |
| 9        | aucune `ATTENTION` ; les sept `TEST … : OK` de l'étape 6 (services, images, mémoire, PostgreSQL, Redis, MinIO, réseau Docker) ; le plan avec `certificat interne : déjà présent, gardé`, `secrets : déjà générés, gardés`, `… : déjà présents, gardés` ; `--dry-run : rien n'a été modifié`                                                                                                                                                                                                                                                                                                             | une `ERREUR` ; un plan qui annonce une génération                                                                         |
| 10       | les sept temps de la partie 4, **sans phrase de passe demandée**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | une demande de phrase de passe ; une `ERREUR`                                                                             |
| 11       | `code de sortie : 0` ; les sept `TEST` du kit ; les trois SHA-256 de la ligne 7 (deux fois) ; `… élément(s) corrigé(s)` ; `droits corrigés : redémarrage des services…` ; `minio=healthy postgres=healthy redis=healthy` ; trois `enabled` ; `ports d'écoute hors boucle locale : conformes au rôle data` ; `TEST écoute : 5432, 6379 et la console 9001 sur 172.16.0.221 seulement ; 9000 sur 172.16.0.221 et la boucle locale de MinIO (127.0.0.1, ::1), jamais 0.0.0.0 : OK` ; `TEST droits : … OK` ; `TEST TLS : … OK` ; `TEST sans TLS : … OK` ; `TEST mémoire : plafonds appliqués …` ; `Terminé` | une `ATTENTION` ou une `ERREUR` ; un SHA-256 différent                                                                    |
| 12       | les trois mêmes valeurs qu'en ligne 7, puis **rien**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | une valeur changée ; une ligne de reproche                                                                                |
| 13       | `700 root:root tls`, `644 root:root tls/ca.crt` ; `600 root:root` pour chaque `.env` ; `600 999:root pg_hba.conf` ; `700 999:root redis` et `600 999:root redis/…` ; `700 999:root tls/postgres`, `tls/redis` et `600 999:root` dedans ; `700 65532:root tls/minio`, `tls/minio/CAs` et `600 65532:root` dedans ; `.gitkeep` seul autre fichier lisible                                                                                                                                                                                                                                                 | un `755`, `750`, `644` ailleurs que `tls/ca.crt` et `.gitkeep` ; un groupe autre que `root`                               |
| 14       | `minio`, `postgres`, `redis` « Up … (healthy) » ; une heure de démarrage de ces minutes-ci pour les trois ; `172.16.0.221:5432` (postgres), `172.16.0.221:6379` (redis), `172.16.0.221:9000`, `127.0.0.1:9000` et `[::1]:9000` (minio), `172.16.0.221:9001` (minio) ; la mémoire sous les plafonds                                                                                                                                                                                                                                                                                                      | une écoute `0.0.0.0` ou `*` ; `127.0.0.1` sur un autre port que 9000                                                      |
| 15       | `ip saddr @isolated jump role_isolated` et `ip saddr @isolated counter packets … drop` ; `0` ; `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une exception pour latex-dev ; une clé d'autorité trouvée                                                                 |
| 17 et 19 | `91f5450f…cc70` aux trois bouts ; puis l'empreinte de l'archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | un SHA-256 différent : n'utilisez pas ce bundle                                                                           |
| 21a, 21b | `OK` ; `83` et `inventaire identique`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | idem lignes 6a, 6b                                                                                                        |
| 22       | le SHA-256 du bundle ; `autorité interne du bundle : SHA-256 04a6b159…6eea` ; puis treize `OK` (PostgreSQL : `integris_app` et `integris_owner` connectés en TLS, mauvais mot de passe refusé, `postgres` refusé ; Redis : `api`, mauvais mot de passe refusé, `collab` `PING`, `collab` refusé en lecture, sans compte refusé ; MinIO : `integris-api` lit `projects`, mauvaise clé refusée, `ops` non listable) ; `Accès depuis app-latex conformes.`                                                                                                                                                 | un `ÉCHEC` (la ligne dit pourquoi, sans secret) ; `déchiffrement impossible` (phrase fausse : rien n'est écrit, relancez) |
| 23       | `9001 : fermé` et `22 : fermé`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `ouvert`                                                                                                                  |

## Ensuite

Transmettez les sorties des lignes 11 à 15, puis 19, 22 et 23. Le bundle des workers reste sur
data-latex, chiffré, jusqu'à leur installation ; l'étape suivante installera app-latex.
