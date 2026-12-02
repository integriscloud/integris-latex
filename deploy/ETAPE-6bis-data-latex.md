# Étape 6 bis (suite) : vérifications de data-latex et test d'accès depuis app-latex

**Où on en est.** La relance de l'étape 6 bis sur data-latex est faite et vérifiée :

- rien n'a été régénéré : empreintes `91f5450f…cc70` (app), `6dd4c5f6…71c4` (compile) et
  `04a6b159…6eea` (autorité) identiques ;
- 14 éléments de droits corrigés, services redémarrés `healthy`, trois clés MinIO ;
- tous les tests passés, puis plus rien à reprocher aux secrets, propriétaires 999 et 65532
  corrects, écoutes conformes, compteur `@isolated` à 0, aucune clé d'autorité.

**Incident pendant cette relance** : plus de 5 minutes bloqué dans `TEST sans TLS`, sur
`timeout 10 … dc exec -T redis redis-cli … PING`. `docker compose exec` n'a cédé ni au SIGTERM de
`timeout` ni à Ctrl+C. Le kit du commit `6f08f84` corrige (docs/spec.md) :

- chaque appel borné passe par `timeout -k 5` (SIGKILL 5 secondes après le SIGTERM), avec l'entrée
  standard sur `/dev/null` ;
- les clients lancés dans un conteneur ont **en plus** leur propre limite (`timeout -k 2 …`,
  `connect_timeout`, `redis-cli -t`), car tuer le client `docker` ne tue pas le processus
  distant ; les conteneurs de test portent un nom et sont supprimés dans tous les cas ;
- les tests en clair se terminent d'eux-mêmes : `psql` borné des deux côtés pour PostgreSQL, une
  connexion TCP bornée depuis l'hôte pour Redis ;
- `setup-data.sh --verify-only` refait **seulement** les vérifications (partie 6), sans rien
  modifier ni redémarrer.

Vérifié sur un banc, chaque test se termine en moins de 15 secondes :

| État des services                                      | Partie 6 (`setup-data.sh`) | `check-data-access.sh`  |
| ------------------------------------------------------ | -------------------------- | ----------------------- |
| Normaux                                                | 4 s en tout                | 0,5 à 1,1 s par test    |
| Figés (`SIGSTOP` : connexion acceptée, aucune réponse) | 10 s au plus par test      | 12,6 s au plus par test |
| Arrêtés                                                | moins d'une seconde        | —                       |

Aucun conteneur de test ne reste après un test interrompu.

Ce document ne contient que la suite. latex-dev ne se connecte jamais à la production ; tout passe
par votre PC (`ssh prod2` pour data-latex, `ssh prod1` pour app-latex). Une commande à la fois.

## 1. Depuis votre PC : l'archive

Ligne 1 : fabrique l'archive du commit `6f08f84` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-6f08f84.tar.gz 6f08f84 deploy docker/texlive && sha256sum /tmp/integris-kit-6f08f84.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-6f08f84.tar.gz .
```

Ligne 3 : son empreinte sur votre PC.

```sh
sha256sum integris-kit-6f08f84.tar.gz
```

Ligne 4 : la copie sur data-latex. Mot de passe demandé.

```sh
scp integris-kit-6f08f84.tar.gz prod2:
```

Ligne 5 : son empreinte sur data-latex. Mot de passe demandé.

```sh
ssh prod2 'sha256sum integris-kit-6f08f84.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 132 075 octets, 83 fichiers) :

```
ecd37caef63cf4dd4dd59474c45b035a1ff3fa9b977138a2d25b71973718cf1c
```

## 2. data-latex (`ssh prod2`) : kit et vérifications seules

Ligne 6a : l'empreinte sur le serveur.

```sh
echo "ecd37caef63cf4dd4dd59474c45b035a1ff3fa9b977138a2d25b71973718cf1c  integris-kit-6f08f84.tar.gz" | sha256sum -c -
```

Ligne 6b : l'extraction sûre. Elle ne touche jamais à `/opt/integris/deploy/secrets` : `tar`
l'exclut, `chown` et `chmod` le sautent, et seul le dossier lui-même est remis en `0700` root.
Puis le comptage (hors `secrets`) et l'inventaire.

```sh
sudo tar -xzf integris-kit-6f08f84.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 7 : **avant** les vérifications, les empreintes, ce que `TEST droits` reprocherait (rien
attendu), et l'heure de démarrage des services.

```sh
sha256sum ~/app.bundle.gpg ~/compile.bundle.gpg; sudo openssl x509 -in /opt/integris/deploy/secrets/tls/ca.crt -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr 'A-F' 'a-f'; sudo bash -c '. /opt/integris/deploy/common/lib.sh; secret_mode_problems'; sudo docker inspect -f '{{.Name}} démarré {{.State.StartedAt}}' $(sudo /opt/integris/deploy/ops/dc ps -q)
```

Ligne 8 : **les vérifications seules** (partie 6 de `setup-data.sh`), chronométrées. Rien n'est
modifié ni redémarré, aucune question n'est posée.

```sh
time sudo /opt/integris/deploy/data/setup-data.sh --verify-only
```

Ligne 9 : **après**, la même chose qu'en ligne 7. Les heures de démarrage doivent être
**identiques** : les vérifications n'ont rien redémarré.

```sh
sha256sum ~/app.bundle.gpg ~/compile.bundle.gpg; sudo openssl x509 -in /opt/integris/deploy/secrets/tls/ca.crt -noout -fingerprint -sha256 | sed 's/.*=//; s/://g' | tr 'A-F' 'a-f'; sudo bash -c '. /opt/integris/deploy/common/lib.sh; secret_mode_problems'; sudo docker inspect -f '{{.Name}} démarré {{.State.StartedAt}}' $(sudo /opt/integris/deploy/ops/dc ps -q)
```

## 3. Le bundle d'app-latex, par votre PC

Ligne 10 : data-latex → PC.

```sh
scp prod2:app.bundle.gpg .
```

Ligne 11 : son SHA-256 sur le PC.

```sh
sha256sum app.bundle.gpg
```

Ligne 12 : PC → app-latex, avec le kit.

```sh
scp app.bundle.gpg integris-kit-6f08f84.tar.gz prod1:
```

Ligne 13 : les deux empreintes sur app-latex.

```sh
ssh prod1 'sha256sum app.bundle.gpg integris-kit-6f08f84.tar.gz'
```

Ligne 14 : la copie du PC n'est plus utile.

```sh
rm app.bundle.gpg
```

## 4. app-latex (`ssh prod1`) : kit et test d'accès

Ligne 15a : l'empreinte sur le serveur.

```sh
echo "ecd37caef63cf4dd4dd59474c45b035a1ff3fa9b977138a2d25b71973718cf1c  integris-kit-6f08f84.tar.gz" | sha256sum -c -
```

Ligne 15b : la même extraction sûre (elle retire aussi les anciens scripts `ca/`, encore présents
sur app-latex).

```sh
sudo tar -xzf integris-kit-6f08f84.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 16 : **le test d'accès**, chronométré. Tapez la phrase de passe des bundles quand elle est
demandée (rien ne s'affiche). Le bundle reste dans `/home/debian` pour l'installation
d'app-latex.

```sh
time sudo /opt/integris/deploy/app/check-data-access.sh /home/debian/app.bundle.gpg
```

Ligne 17 : depuis app-latex, ce que le pare-feu ne laisse pas passer vers data-latex, et aucun
conteneur de test restant.

```sh
for port in 9001 22; do timeout -k 2 5 bash -c "</dev/tcp/172.16.0.221/$port" 2>/dev/null && echo "$port : ouvert" || echo "$port : fermé"; done; sudo docker ps -a --format '{{.Names}}' | grep -c integris-check
```

## 5. Sortie attendue, et ce qui doit vous arrêter

| Ligne    | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Arrêtez-vous si…                                                                                                                      |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 5        | la même empreinte qu'aux lignes 1 et 3                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | une autre empreinte                                                                                                                   |
| 6a, 15a  | `integris-kit-6f08f84.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `FAILED`                                                                                                                              |
| 6b, 15b  | `83` (les 83 fichiers de l'archive, moins le `.gitkeep` de `secrets` que l'extraction exclut, plus `inventory.env`), puis `inventaire identique`                                                                                                                                                                                                                                                                                                                                                                                                                      | autre nombre ; une ligne `<` ou `>`                                                                                                   |
| 7        | `91f5450f…cc70  /home/debian/app.bundle.gpg`, `6dd4c5f6…71c4  /home/debian/compile.bundle.gpg`, puis `04a6b159…6eea` (le certificat de l'autorité) ; **aucune** ligne de reproche ; trois lignes `/integris-data-minio-1 démarré …`, `/integris-data-postgres-1 démarré …`, `/integris-data-redis-1 démarré …` (l'heure du redémarrage de la relance)                                                                                                                                                                                                                 | une empreinte changée ; une ligne de reproche (l'extraction aurait touché `secrets` : signalez-le, ne relancez rien)                  |
| 8        | `==> 6. Vérifications`, `ports d'écoute hors boucle locale : conformes au rôle data`, `TEST écoute : … OK`, `TEST droits : … OK`, `TEST TLS : … OK`, `TEST sans TLS : … OK`, `TEST mémoire : plafonds appliqués …` et l'usage des trois conteneurs, puis `Terminé (vérifications seules : rien n'a été modifié ni redémarré).` et les trois empreintes ; `real` de quelques secondes (moins d'une minute dans tous les cas)                                                                                                                                           | une `ERREUR` ; aucune question ne doit être posée                                                                                     |
| 9        | exactement les mêmes lignes qu'en 7, **heures de démarrage comprises**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | une heure de démarrage différente : un service a redémarré, signalez-le                                                               |
| 11 et 13 | `91f5450f…cc70` aux trois bouts ; puis l'empreinte de l'archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | un SHA-256 différent : n'utilisez pas ce bundle                                                                                       |
| 16       | le SHA-256 du bundle ; `autorité interne du bundle : SHA-256 04a6b159…6eea` ; treize `OK` (PostgreSQL : `integris_app` et `integris_owner` connectés en TLS, mauvais mot de passe refusé, `postgres` refusé ; Redis : `api`, mauvais mot de passe refusé, `collab` `PING`, `collab` refusé en lecture, sans compte refusé ; MinIO : `integris-api` lit `projects`, mauvaise clé refusée, `ops` non listable) ; `Accès depuis app-latex conformes.` ; `real` d'environ une minute, téléchargement des images compris (moins de 20 secondes par test dans tous les cas) | un `ÉCHEC` (la ligne dit pourquoi, sans secret) ; `déchiffrement impossible` (phrase fausse : rien n'est écrit, relancez la ligne 16) |
| 17       | `9001 : fermé`, `22 : fermé`, puis `0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `ouvert` ; un nombre autre que `0`                                                                                                    |

## Ensuite

Transmettez les sorties des lignes 7, 8, 9, 13, 16 et 17. Le bundle des workers reste sur
data-latex, chiffré, jusqu'à leur installation. L'étape suivante installera app-latex
(`gen-secrets.sh app --bundle`, valeurs de production, migrations, Nginx, Let's Encrypt).
