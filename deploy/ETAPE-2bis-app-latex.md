# Étape 2 bis : kit corrigé pour le réseau réel, `harden.sh --dry-run` sur app-latex

> **Mise à jour du 2 décembre 2026** : les commandes d'extraction du kit ne touchent plus jamais à
> `/opt/integris/deploy/secrets` (ni `tar`, ni `chown`, ni `chmod`), et le comptage des fichiers
> l'exclut (README 2.1). Les nombres attendus ci-dessous en tiennent compte.

Le test réseau de l'étape 2 a montré que latex-dev est dans le même réseau privé partagé que la
production : depuis app-latex, son adresse publique 102.204.24.224 ne répond pas (pas de retour
NAT), son adresse privée 172.16.0.224 répond. Le kit en tient compte :

- **Sauvegarde** : `backup.latex.internal` = **172.16.0.224:8443**. Chaque serveur autorise
  explicitement cette sortie, avant le refus du réseau privé (Application) ou de tout le reste
  (Données et Compilation, sortie en `policy drop`).
- **Isolement** : les 4 pare-feu refusent toute connexion nouvelle venant de 172.16.0.224
  (`ISOLATED_IPS`), juste après les réponses aux connexions du serveur lui-même et avant toute
  autre règle (SSH, ping, ports du rôle). Une seule exception : le **443 d'app-latex**, pour
  Uptime Kuma. Le dry-run **teste** ces règles (lignes `TEST`).
- **Côté latex-dev** (pas dans cette étape) : serveur REST en ajout seul qui n'écoute que sur
  172.16.0.224:8443 ; pare-feu de latex-dev ouvert sur 8443 aux seules 172.16.0.220 à .223 ;
  certificat auto-signé épinglé par les serveurs (README 3.5) ; Uptime Kuma qui sonde app-latex
  par 172.16.0.220:443 sous le vrai nom, plus une surveillance externe du chemin public
  (`deploy/monitoring/uptime-kuma.md`).

Cette étape ne fait que **remplacer le kit, mettre l'inventaire à jour et lancer le dry-run**.
Pas de paquet, pas de pare-feu, pas de changement SSH. latex-dev ne se connecte jamais à la
production : tout passe par votre PC.

**Une commande à la fois.** Collez chaque ligne seule, attendez son résultat, puis passez à la
suivante. Ne collez jamais plusieurs lignes d'un coup quand un mot de passe peut être demandé
(`scp` et `ssh prod1`) : les lignes suivantes partiraient dans la saisie du mot de passe.

## 1. Depuis votre PC : nouvelle archive et transfert

Ligne 1 : fabrique l'archive du commit `31151c0` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-31151c0.tar.gz 31151c0 deploy docker/texlive && sha256sum /tmp/integris-kit-31151c0.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-31151c0.tar.gz .
```

Ligne 3 : son empreinte sur votre PC (macOS : `shasum -a 256 …` ; PowerShell : `Get-FileHash …`).

```sh
sha256sum integris-kit-31151c0.tar.gz
```

Ligne 4 : la copie sur app-latex. Mot de passe demandé.

```sh
scp integris-kit-31151c0.tar.gz prod1:
```

Ligne 5 : son empreinte sur app-latex. Mot de passe demandé.

```sh
ssh prod1 'sha256sum integris-kit-31151c0.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 78 011 octets, 73 fichiers) :

```
46904c2ab70b40f14ea6262bdc33a5b5740e5fad88891c9fe6b6ccd75a5c457d
```

**Arrêtez-vous** si une empreinte diffère : refaites la copie et signalez-le.

## 2. Sur app-latex : `ssh prod1` (mot de passe), puis une ligne à la fois

Ligne 1 : vérifie l'empreinte sur le serveur.

```sh
echo "46904c2ab70b40f14ea6262bdc33a5b5740e5fad88891c9fe6b6ccd75a5c457d  integris-kit-31151c0.tar.gz" | sha256sum -c -
```

Ligne 2 : extrait la nouvelle version par-dessus celle de l'étape 2 (aucun fichier n'a disparu ;
`inventory.env` n'est pas dans l'archive, il n'est pas touché).

```sh
sudo tar -xzf integris-kit-31151c0.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets
```

Ligne 3 : remet les droits.

```sh
sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets
```

Ligne 4 : compte les fichiers (ceux du kit, plus votre `inventory.env`).

```sh
sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 5 : garde l'inventaire de l'étape 2, avant de le remplacer.

```sh
sudo cp /opt/integris/deploy/inventory.env /root/inventory.env.etape2
```

Ligne 6 : pose le nouvel inventaire (sans `-n` cette fois : celui de l'étape 2 doit être remplacé).

```sh
sudo cp /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env
```

Ligne 7 : montre les **valeurs** qui ont changé entre les deux (les commentaires sont ignorés).

```sh
sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /root/inventory.env.etape2) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env)'
```

Ligne 8 : les valeurs qui comptent pour le durcissement.

```sh
sudo grep -E '^(APP_IP|PRIVATE_NET|ADMIN_IPS|ADMIN_USER|SSH_PASSWORD_LOGIN|DNS_SERVERS|NTP_SERVERS|ISOLATED_IPS|BACKUP_HOST_IP|BACKUP_PORT)=' /opt/integris/deploy/inventory.env
```

Ligne 9 : l'empreinte de votre fichier SSH, pour vérifier à la fin que rien n'a bougé.

```sh
sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf
```

Ligne 10 : **le dry-run**. Tout ce qu'il ferait va dans `~/harden-dry-run-2bis.txt`, sans rien
appliquer, puis son code de sortie s'affiche.

```sh
sudo /opt/integris/deploy/common/harden.sh app --dry-run > ~/harden-dry-run-2bis.txt 2>&1; echo "code de sortie : $?"
```

Ligne 11 : **les tests du pare-feu** et les éventuelles erreurs.

```sh
grep -E 'TEST|ERREUR' ~/harden-dry-run-2bis.txt
```

Ligne 12 : le plan affiché en tête.

```sh
head -15 ~/harden-dry-run-2bis.txt
```

Ligne 13 : l'entrée du pare-feu (ensembles d'adresses, isolement, SSH).

```sh
sed -n '/^--- \/etc\/nftables.conf/,/jump role_input/p' ~/harden-dry-run-2bis.txt | grep -v '^ *#'
```

Ligne 14 : les chaînes du rôle (entrée publique, exception de latex-dev, sortie).

```sh
sed -n '/chain role_input/,$p' ~/harden-dry-run-2bis.txt | sed -n '1,/^}/p' | grep -v '^ *#'
```

Ligne 15 : vérifie que rien n'a été modifié sur le serveur.

```sh
sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf; ls /etc/ssh/sshd_config.d/; command -v nft || echo "nft : toujours absent"; sudo swapon --show; grep -c latex.internal /etc/hosts; echo "fin des vérifications"
```

## 3. Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                                                                                                | Arrêtez-vous si…                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `integris-kit-31151c0.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                      | `FAILED`                                                                                                                                 |
| 4     | `73` (72 fichiers du kit hors `secrets` et votre `inventory.env`)                                                                                                                                                                                                                                                                                                                                      | autre nombre                                                                                                                             |
| 7     | `20c20,21`, `< BACKUP_HOST_IP=102.204.24.224`, `---`, `> ISOLATED_IPS=172.16.0.224`, `> BACKUP_HOST_IP=172.16.0.224`, puis `21a23`, `> BACKUP_CERT_SHA256=` (vide pour l'instant : rempli à la mise en place de la sauvegarde)                                                                                                                                                                         | toute autre ligne `<` : une valeur que vous aviez changée à la main serait perdue (elle reste dans `/root/inventory.env.etape2`)         |
| 8     | `APP_IP=172.16.0.220`, `PRIVATE_NET=172.16.0.0/16`, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian`, `SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS="172.16.0.28 8.8.8.8"`, `NTP_SERVERS="0.debian.pool.ntp.org 1.debian.pool.ntp.org"`, `ISOLATED_IPS=172.16.0.224`, `BACKUP_HOST_IP=172.16.0.224`, `BACKUP_PORT=8443`                                                                                        | une valeur différente ou absente                                                                                                         |
| 9     | la même empreinte qu'à l'étape 2                                                                                                                                                                                                                                                                                                                                                                       | une autre empreinte : le fichier a changé depuis, signalez-le                                                                            |
| 10    | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                   | autre code                                                                                                                               |
| 11    | trois lignes : `TEST isolement : rien de nouveau n'entre depuis 172.16.0.224 (latex-dev), avant toute autre règle, sauf le 443 (Uptime Kuma) : OK` ; `TEST sauvegarde : sortie vers 172.16.0.224:8443 autorisée avant le refus de 172.16.0.0/16 : OK` ; `TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application`                                                 | une ligne `ERREUR`, ou un `TEST` absent                                                                                                  |
| 12    | `Ce script va, sur ce serveur (app, 172.16.0.220)`, `backup.latex.internal (172.16.0.224, port 8443)`, `rien de nouveau depuis 172.16.0.224 (latex-dev) sauf le 443 (Uptime Kuma)`, `sortie vers la sauvegarde 172.16.0.224:8443`                                                                                                                                                                      | `102.204.24.224` quelque part                                                                                                            |
| 13    | `set admin` `{ 102.180.94.121 }`, `set isolated` `{ 172.16.0.224 }`, `set resolvers` `{ 172.16.0.28, 8.8.8.8 }` ; dans `chain input`, dans cet ordre : `iif lo accept`, `ct state established,related accept`, `ct state invalid drop`, `ip saddr @isolated jump role_isolated`, `ip saddr @isolated counter drop`, puis l'ICMP, `tcp dport 22 ip saddr @admin ct state new accept`, `jump role_input` | une règle `accept` (hors `lo` et `established`) **avant** les deux lignes `@isolated`                                                    |
| 14    | `role_input` : `tcp dport { 80, 443 } accept` ; `role_isolated` : `tcp dport 443 accept` seulement ; `role_output` : `ip daddr 172.16.0.221 tcp dport { 5432, 6379, 9000 } accept`, `ip daddr 172.16.0.224 tcp dport 8443 accept`, `ip daddr 172.16.0.0/16 drop`, dans cet ordre                                                                                                                       | `role_isolated` avec autre chose que le 443 ; la ligne 8443 après le `drop`                                                              |
| 15    | la **même** empreinte qu'à la ligne 9 ; vos fichiers SSH seulement (pas de `10-integris.conf`) ; `nft : toujours absent` ; aucune ligne de swap ; `0` (pas encore de nom `*.latex.internal` dans `/etc/hosts`) ; `fin des vérifications`                                                                                                                                                               | une empreinte différente, un `10-integris.conf` ou un nom `latex.internal` apparu : le dry-run aurait modifié quelque chose, signalez-le |

## Ensuite

Transmettez les sorties des lignes 7 à 15. L'étape 3 sera le vrai `harden.sh app` (deux sessions
SSH ouvertes depuis 102.180.94.121, test d'une nouvelle session après le rechargement de SSH,
confirmation du pare-feu avant 2 minutes). Côté latex-dev, plus tard et par vous : certificat
(`make-cert.sh`), ligne de pare-feu 8443, serveur REST, Uptime Kuma (README 3.5 et 6).
