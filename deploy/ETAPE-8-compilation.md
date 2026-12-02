# Étape 8 : serveurs de compilation (compilation-1 puis compilation-2)

Les deux serveurs de compilation reçoivent leurs secrets (bundle `compile.bundle.gpg` de
data-latex), l'accès aux images, l'image TeX Live, puis le worker et le proxy du socket Docker.
Ensuite : contrôles d'isolement, génération des aperçus de la galerie, et une **compilation réelle
depuis l'éditeur en production**.

Même modèle que les étapes précédentes : **contrôles en lecture seule** (parties 2 à 4), **point
d'arrêt** (partie 5), **vrai lancement** (parties 6 et 7, un serveur après l'autre),
**vérifications** (parties 8 à 10). Kit du commit `6da7795` ; image du worker de la version
déployée sur app-latex, `391a908` (`391a908f514480f9362a05c8dc143ddc272cf4a6`, déjà construite à
l'étape 7). Tous les appels qui attendent sont bornés (`timeout -k`). latex-dev ne se connecte
jamais à la production ; tout passe par votre PC : `ssh prod2` (data-latex), `ssh prod3`
(compilation-1), `ssh prod4` (compilation-2). Une commande à la fois.

## 0. À préparer avant de commencer

- **La phrase de passe des bundles** (étape 6).
- **Le jeton GitHub `read:packages`** des serveurs (étape 7, le même) et le compte GitHub.
- **L'empreinte du bundle** `compile.bundle.gpg`, relevée à l'étape 6 bis : `6dd4c5f6…71c4`.
- **Du temps** : l'image TeX Live se construit sur chaque serveur (environ 10 Go téléchargés, 15 à
  40 minutes par serveur). Gardez une seconde session SSH ouverte sur le serveur en cours.
- **Rappel** : les sauvegardes des 4 serveurs viennent juste après cette étape, **avant le premier
  testeur**.

## 1. Depuis votre PC : le kit et le bundle

Ligne 1 : la CI de `main` doit être verte.

```sh
ssh latex-dev 'timeout -k 5 60 gh run list --workflow ci.yml --branch main --limit 1'
```

Ligne 2 : l'archive du kit `6da7795` sur latex-dev et son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-6da7795.tar.gz 6da7795 deploy docker/texlive && sha256sum /tmp/integris-kit-6da7795.tar.gz'
```

Ligne 3 : la copie sur votre PC, puis son empreinte.

```sh
scp latex-dev:/tmp/integris-kit-6da7795.tar.gz .
```

```sh
sha256sum integris-kit-6da7795.tar.gz
```

Ligne 4 : la copie sur data-latex, compilation-1 et compilation-2 (mot de passe demandé trois
fois).

```sh
scp integris-kit-6da7795.tar.gz prod2:
```

```sh
scp integris-kit-6da7795.tar.gz prod3:
```

```sh
scp integris-kit-6da7795.tar.gz prod4:
```

**Attendu** : la même empreinte aux lignes 2 et 3 (archive de 156 321 octets, 93 fichiers) :

```
90aabe3a014ed98fc00de33175f4acd9e9b17869386a814944a662b4f25dd0ff
```

Ligne 5 : **le bundle**, de data-latex vers votre PC, puis vers les deux serveurs de compilation,
avec son empreinte aux trois bouts. Il est chiffré (phrase de passe des bundles) ; il ne passe
jamais par latex-dev.

```sh
ssh prod2 'sha256sum compile.bundle.gpg'
```

```sh
scp prod2:compile.bundle.gpg .
```

```sh
sha256sum compile.bundle.gpg
```

```sh
scp compile.bundle.gpg prod3:
```

```sh
scp compile.bundle.gpg prod4:
```

```sh
ssh prod3 'sha256sum compile.bundle.gpg'
```

```sh
ssh prod4 'sha256sum compile.bundle.gpg'
```

**Attendu** : cinq fois la même empreinte, qui commence par `6dd4c5f6` et finit par `71c4`. Une
autre empreinte : arrêtez-vous.

## 2. data-latex (`ssh prod2`) : le kit

Ligne 6 : l'empreinte, puis l'extraction sûre (elle ne touche jamais à `secrets`).

```sh
echo "90aabe3a014ed98fc00de33175f4acd9e9b17869386a814944a662b4f25dd0ff  integris-kit-6da7795.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-6da7795.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 7 : l'inventaire du kit, en gardant l'ancien dans `/root/inventory.env.etape7`.

```sh
sudo cp /opt/integris/deploy/inventory.env /root/inventory.env.etape7 && sudo cp /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /root/inventory.env.etape7) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env)'
```

Ligne 8 : les aperçus de la galerie, avant tout worker (lecture seule, une seule mesure).

```sh
sudo /opt/integris/deploy/data/previews-status.sh --once
```

## 3. compilation-1 (`ssh prod3`) : contrôles en lecture seule

Ligne 9 : l'empreinte, puis l'extraction sûre.

```sh
echo "90aabe3a014ed98fc00de33175f4acd9e9b17869386a814944a662b4f25dd0ff  integris-kit-6da7795.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-6da7795.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 10 : l'inventaire du kit, en gardant l'ancien dans `/root/inventory.env.etape5`.

```sh
sudo cp /opt/integris/deploy/inventory.env /root/inventory.env.etape5 && sudo cp /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /root/inventory.env.etape5) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env)'
```

Ligne 11 : **la sortie du pare-feu**, avant toute image : root passe en HTTPS (certificat des
registres vérifié), un utilisateur ordinaire et le port 80 sont refusés.

```sh
sudo /opt/integris/deploy/ops/egress-check.sh compile1
```

Ligne 12 : l'accès en lecture aux images (compte GitHub visible, jeton invisible, deux fois), puis
leur présence.

```sh
sudo /opt/integris/deploy/ops/registry-login.sh
```

```sh
sudo /opt/integris/deploy/ops/registry-login.sh --check 391a908f514480f9362a05c8dc143ddc272cf4a6
```

Ligne 13 : gVisor, disque, mémoire, rien d'installé encore, le bundle là.

```sh
sudo timeout -k 5 20 docker info --format '{{json .Runtimes}}' | grep -o '"runsc"'; df -BG --output=avail /var/lib/docker | tail -1; free -m | awk '/Mem/ {print $2" Mo de mémoire"}'; sudo timeout -k 5 20 docker ps -aq | wc -l; ls -l /home/debian/compile.bundle.gpg
```

## 4. compilation-2 (`ssh prod4`) : les mêmes contrôles

Ligne 14 : les lignes 9 à 13, à l'identique, sauf la ligne 11 avec `compile2` :

```sh
sudo /opt/integris/deploy/ops/egress-check.sh compile2
```

## 5. POINT D'ARRÊT : envoyez-moi la sortie des lignes 1 à 14

**Ne lancez pas la partie 6 avant mon accord.** Attendu en bref (détail en partie 11) : CI verte ;
la même empreinte du kit partout et `93` fichiers sur les trois serveurs ; cinq fois la
même empreinte du bundle ; sur chaque serveur, l'inventaire ne fait qu'ajouter ou remplir des
valeurs (aucune adresse ne change) ; ligne 8 : `0 prêts … en attente` (pas encore de worker) ;
`Sortie conforme` ; `Connecté à ghcr.io` et les trois images
`présente` ; `"runsc"`, 25 Go libres au moins, `0` conteneur, le bundle présent.

## 6. compilation-1 (`ssh prod3`) : lancement (après mon accord)

Ligne 15 : **les secrets** : la phrase de passe du bundle (invisible), puis `worker.env` et
`sandbox.env` écrits, l'autorité interne installée (son empreinte SHA-256 s'affiche : la même
qu'à l'étape 7 sur app-latex), et le bundle effacé de ce serveur.

```sh
sudo /opt/integris/deploy/scripts/gen-secrets.sh compile1 --bundle /home/debian/compile.bundle.gpg
```

Ligne 16 : rien à remplir, droits, bundle effacé (aucune valeur affichée).

```sh
sudo grep -cE '^[A-Z0-9_]+=.*__(FILL_ME|GENERATE)__' /opt/integris/deploy/secrets/worker.env /opt/integris/deploy/secrets/sandbox.env; sudo stat -c '%a %U %n' /opt/integris/deploy/secrets/worker.env /opt/integris/deploy/secrets/sandbox.env /opt/integris/deploy/secrets/release.env; ls /home/debian/compile.bundle.gpg 2>&1 | tail -1; sudo grep -E '^(ROLE|IMAGE_REPO|DOCKER_GID)=' /opt/integris/deploy/secrets/release.env
```

Ligne 17 : **l'image TeX Live**, construite ici depuis `docker/texlive` du kit (image de base
épinglée par empreinte, tirée par Docker en root sur 443), puis une compilation d'essai dans
gVisor. 15 à 40 minutes ; le script s'arrête seul au bout de 2 heures.

```sh
sudo /opt/integris/deploy/compile/build-texlive.sh
```

Ligne 18 : **le worker et le proxy du socket Docker**, image du worker de la version déployée
(tirée de GHCR), worker en réseau hôte, proxy sans réseau.

```sh
sudo /opt/integris/deploy/ops/update.sh 391a908f514480f9362a05c8dc143ddc272cf4a6
```

Ligne 19 : **les contrôles** : Redis et MinIO de data-latex en TLS avec le compte worker (et
seulement ses droits : le bucket `projects` refusé), le bac à sable (gVisor, sans réseau, non
root, lecture seule), le proxy, les journaux. Moins de 2 minutes.

```sh
sudo /opt/integris/deploy/compile/check-compile.sh
```

Ligne 20 : rien n'écoute de nouveau, état des conteneurs.

```sh
sudo ss -Htln | awk '{print $4}' | sort -u | paste -sd' '; sudo /opt/integris/deploy/ops/dc ps --format '{{.Service}} {{.Status}}'
```

Ligne 21 (votre PC) : l'API voit désormais un worker.

```sh
curl -sS --max-time 15 https://latex.integriscloud.com/api/health/ready
```

**Continuez avec compilation-2 seulement si** les lignes 15 à 21 donnent ce qu'attend la partie
11 ; sinon, arrêtez-vous et envoyez-moi la sortie.

## 7. compilation-2 (`ssh prod4`) : lancement

Ligne 22 : les lignes 15 à 20, à l'identique, sauf la ligne 15 avec `compile2` :

```sh
sudo /opt/integris/deploy/scripts/gen-secrets.sh compile2 --bundle /home/debian/compile.bundle.gpg
```

Ligne 23 : **le bundle, effacé partout** une fois les deux serveurs servis : sur data-latex
(`ssh prod2`), puis sur votre PC. S'il faut un jour réinstaller un serveur de compilation,
`gen-secrets.sh data --bundles` le refait sur data-latex.

```sh
shred -u /home/debian/compile.bundle.gpg && ls /home/debian/*.bundle.gpg 2>&1 | tail -2
```

```sh
rm -f compile.bundle.gpg; ls compile.bundle.gpg 2>&1
```

## 8. Les aperçus de la galerie (data-latex, `ssh prod2`)

Ils se font seuls : l'API met chaque modèle public en file toutes les minutes, derrière les
compilations, et les workers dessinent la première page de chaque langue. Ligne 24 : la
progression, jusqu'à la fin (une heure au plus ; une ligne à chaque changement).

```sh
sudo /opt/integris/deploy/data/previews-status.sh --timeout 3600
```

Ligne 25 (navigateur) : la galerie `https://latex.integriscloud.com/fr/templates` montre les
modèles avec leur aperçu.

## 9. Compilation réelle depuis l'éditeur

Ligne 26 (navigateur, connecté avec votre compte) : _Nouveau projet_ → projet vide, nommé
**test production** ; dans `main.tex`, ajoutez une ligne de texte, puis _Compiler_. Attendu : le
PDF s'affiche en quelques secondes, et le bouton de téléchargement ouvre un PDF servi par
`latex-files.integriscloud.com`.

Ligne 27 : sur chaque serveur de compilation, les bacs à sable terminés depuis 10 minutes (heure,
code de sortie ; un seul des deux serveurs a pu prendre votre compilation).

```sh
sudo timeout -k 5 20 docker events --since 10m --until "$(($(date +%s) + 2))" --filter label=integris.compile=1 --filter event=die --format '{{.Time}} {{index .Actor.Attributes "exitCode"}}' | while read -r t c; do echo "$(date -d "@$t" +%H:%M:%S) code $c"; done | tail -3
```

## 10. Vérifications finales

Ligne 28 (votre PC) : santé publique.

```sh
curl -sS --max-time 15 https://latex.integriscloud.com/api/health/ready
```

Ligne 29 : sur chaque serveur de compilation, plus aucun conteneur de test, le bac à sable fini,
la place restante.

```sh
sudo timeout -k 5 20 docker ps -a --format '{{.Names}} {{.Image}} {{.Status}}'; df -BG --output=avail /var/lib/docker | tail -1
```

## 11. Sortie attendue, et ce qui doit vous arrêter

| Ligne  | Attendu                                                                                                                                                            | Arrêtez-vous si…                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1      | `completed success` sur le dernier commit de `main`                                                                                                                | une CI rouge ou en cours                                                         |
| 2, 3   | la même empreinte `90aabe3a014ed98f…`                                                                                                                              | une autre empreinte                                                              |
| 5      | cinq fois `6dd4c5f6…71c4`                                                                                                                                          | une autre empreinte, ou `No such file` sur data-latex                            |
| 6, 9   | `integris-kit-6da7795.tar.gz: OK`, puis `93`                                                                                                                       | `FAILED` ; autre nombre                                                          |
| 7, 10  | seulement des lignes ajoutées ou remplies (`>`), aucune adresse (`*_IP`) changée                                                                                   | une adresse qui change                                                           |
| 8      | `0 prêts, 0 en échec, N en attente, N publiés, sur N modèles publics` (publiés par les données initiales ; la galerie n'affiche un modèle qu'avec son aperçu)      | des modèles déjà prêts (une autre compilation tourne ?)                          |
| 11     | six `root → … :443 OK`, `nobody → ghcr.io:443 : refusé OK`, `deb.debian.org:80 (HTTP) : refusé OK`, `Sortie conforme`                                              | un `ÉCHEC` : ne tirez aucune image                                               |
| 12     | `Connecté à ghcr.io` ; `…-app`, `…-worker`, `…-tools` : `présente`                                                                                                 | `connexion refusée` ; une image `absente`                                        |
| 13     | `"runsc"` ; au moins `25G` ; la mémoire ; `0` ; le bundle                                                                                                          | pas de `runsc` ; moins de 25 Go                                                  |
| 15     | `autorité interne installée … SHA-256 …` (celle de l'étape 7), `Fichiers du serveur compile-1` (puis `compile-2`), `Terminé.`                                      | une phrase de passe refusée trois fois                                           |
| 16     | `0` pour chaque fichier ; `600 root` trois fois ; `No such file or directory` ; `ROLE=compile1`, `IMAGE_REPO=ghcr.io/integriscloud/integris-latex`, `DOCKER_GID=…` | un nombre autre que `0`                                                          |
| 17     | `Espace libre pour Docker : … Go`, la construction, puis `OK : main.pdf produit dans le bac à sable gVisor`                                                        | `moins de 25 Go libres` ; `pas de PDF produit`                                   |
| 18     | `sandbox-proxy : running`, `worker : running`, `Version 391a908… en place sur compile1`                                                                            | `n'est pas en bonne santé`                                                       |
| 19     | toutes les lignes `OK` (Redis 6, MinIO 6, bac à sable 8, proxy et services 4), `2` lignes `worker connected to Redis` au moins, `Serveur compile1 conforme`        | un `ÉCHEC`                                                                       |
| 20     | seulement `0.0.0.0:22` (et `[::]:22`) ; `sandbox-proxy Up …`, `worker Up …`                                                                                        | un autre port en écoute                                                          |
| 21, 28 | `200` et un état `ok` (base, Redis, MinIO, workers ≥ 1)                                                                                                            | `503` après la ligne 18                                                          |
| 23     | `No such file or directory` (data-latex, puis PC) ; `app.bundle.gpg` peut rester, ou être effacé de la même façon                                                  | —                                                                                |
| 24     | des lignes qui progressent, puis `Tous les aperçus sont prêts (N modèles, N publiés)`                                                                              | `aperçus en échec` (la liste suit) ; `pas terminé après 3600 s`                  |
| 26     | le PDF du projet « test production »                                                                                                                               | une erreur de compilation sur un projet vide (envoyez-la moi)                    |
| 27     | sur l'un des deux serveurs au moins, une ligne récente `HH:MM:SS code 0` (votre compilation ; les aperçus en ajoutent)                                             | aucune ligne sur les deux ; un code autre que `0` à l'heure de votre compilation |
| 29     | `integris-compile-sandbox-proxy-1` et `integris-compile-worker-1` seulement ; la place restante                                                                    | un conteneur `integris-check-…` ou un bac à sable qui reste                      |

## Ensuite

Les sauvegardes des 4 serveurs vers latex-dev (README 3.5 et 5.5), **avant d'inviter le premier
testeur**.
