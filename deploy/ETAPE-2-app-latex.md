# Étape 2 : kit à jour et `harden.sh --dry-run` sur app-latex (102.204.24.220)

> **Mise à jour du 2 décembre 2026** : les commandes d'extraction du kit ne touchent plus jamais à
> `/opt/integris/deploy/secrets` (ni `tar`, ni `chown`, ni `chmod`), et le comptage des fichiers
> l'exclut (README 2.1). Les nombres attendus ci-dessous en tiennent compte.

Cette étape remplace le kit de l'étape 1 (commit `c67b313`) par celui du commit `586dd7a`, pose
l'inventaire, puis lance **uniquement** `harden.sh app --dry-run` : le script affiche tout ce
qu'il ferait (fichiers, pare-feu) et **ne change rien**. Pas de paquet, pas de pare-feu, pas de
changement SSH : votre fichier `/etc/ssh/sshd_config.d/05-integris-acces.conf` reste tel quel.

latex-dev ne se connecte jamais à la production : tout passe par votre PC.

**Une commande à la fois.** Collez chaque ligne seule, attendez son résultat, puis passez à la
suivante. Ne collez jamais plusieurs lignes d'un coup quand un mot de passe peut être demandé
(`scp` et `ssh prod1` le demandent) : les lignes suivantes partiraient dans la saisie du mot de
passe.

## 1. Depuis votre PC : nouvelle archive et transfert

Ligne 1 : fabrique l'archive du commit `586dd7a` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-586dd7a.tar.gz 586dd7a deploy docker/texlive && sha256sum /tmp/integris-kit-586dd7a.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-586dd7a.tar.gz .
```

Ligne 3 : son empreinte sur votre PC (macOS : `shasum -a 256 integris-kit-586dd7a.tar.gz` ;
Windows PowerShell : `Get-FileHash integris-kit-586dd7a.tar.gz`).

```sh
sha256sum integris-kit-586dd7a.tar.gz
```

Ligne 4 : la copie sur app-latex. Mot de passe demandé.

```sh
scp integris-kit-586dd7a.tar.gz prod1:
```

Ligne 5 : son empreinte sur app-latex. Mot de passe demandé.

```sh
ssh prod1 'sha256sum integris-kit-586dd7a.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 69 977 octets) :

```
112caf8b93a8b9a60dd5ee7d5c40136f3e9ac7243240b98cb50b873a46bb7717
```

**Arrêtez-vous** si une empreinte diffère : refaites la copie et signalez-le.

## 2. Sur app-latex : `ssh prod1` (mot de passe), puis une ligne à la fois

`sudo` ne demande pas de mot de passe au compte `debian`, mais gardez le rythme d'une ligne à la
fois : chaque résultat se lit avant la suite.

Ligne 1 : vérifie l'empreinte sur le serveur.

```sh
echo "112caf8b93a8b9a60dd5ee7d5c40136f3e9ac7243240b98cb50b873a46bb7717  integris-kit-586dd7a.tar.gz" | sha256sum -c -
```

Ligne 2 : extrait la nouvelle version par-dessus celle de l'étape 1 (aucun fichier n'a disparu
entre les deux versions ; le dossier des secrets est vide).

```sh
sudo tar -xzf integris-kit-586dd7a.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets
```

Ligne 3 : remet les droits (kit à root, non modifiable par les autres comptes, secrets en 700).

```sh
sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets
```

Ligne 4 : compte les fichiers du kit.

```sh
sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 5 : pose l'inventaire. Toutes les valeurs dont `harden.sh` a besoin y sont déjà (adresses,
`ADMIN_IPS`, `debian`, mot de passe SSH, DNS, NTP). `-n` : un inventaire déjà présent n'est
jamais écrasé.

```sh
sudo cp -n /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env
```

Ligne 6 : affiche les valeurs qui comptent pour le durcissement.

```sh
sudo grep -E '^(APP_IP|PRIVATE_NET|ADMIN_IPS|ADMIN_USER|SSH_PASSWORD_LOGIN|DNS_SERVERS|NTP_SERVERS)=' /opt/integris/deploy/inventory.env
```

Ligne 7 : garde une copie de votre fichier SSH, pour vérifier à la fin que rien n'a bougé.

```sh
sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf
```

Ligne 8 : **le dry-run**. Il écrit tout ce qu'il ferait dans `~/harden-dry-run.txt`, sans rien
appliquer, puis affiche son code de sortie.

```sh
sudo /opt/integris/deploy/common/harden.sh app --dry-run > ~/harden-dry-run.txt 2>&1; echo "code de sortie : $?"
```

Ligne 9 : le plan affiché en tête.

```sh
head -20 ~/harden-dry-run.txt
```

Ligne 10 : les deux fichiers SSH qu'il écrirait.

```sh
grep -A7 -E '^--- /etc/ssh/sshd_config.d/(05|10)-integris' ~/harden-dry-run.txt
```

Ligne 11 : le pare-feu qu'il appliquerait (entrée, SSH, ports du rôle).

```sh
sed -n '/^--- \/etc\/nftables.conf/,/chain role_output/p' ~/harden-dry-run.txt
```

Ligne 12 : la source de l'heure et fail2ban.

```sh
grep -A2 '^--- /etc/chrony/sources.d/integris.sources' ~/harden-dry-run.txt; grep -E '^(maxretry|bantime|ignoreip) ' ~/harden-dry-run.txt
```

Ligne 13 : vérifie que rien n'a été modifié sur le serveur.

```sh
sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf; ls /etc/ssh/sshd_config.d/; command -v nft || echo "nft : toujours absent"; sudo swapon --show; echo "fin des vérifications"
```

Ligne 14 (facultative) : relire tout le dry-run, page par page (`q` pour quitter).

```sh
less ~/harden-dry-run.txt
```

## 3. Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                   | Arrêtez-vous si…                                                                                                                     |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | `integris-kit-586dd7a.tar.gz: OK`                                                                                                                                                                                                                                                                         | `FAILED`                                                                                                                             |
| 4     | `70`                                                                                                                                                                                                                                                                                                      | autre nombre                                                                                                                         |
| 6     | `APP_IP=172.16.0.220`, `PRIVATE_NET=172.16.0.0/16`, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian`, `SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS="172.16.0.28 8.8.8.8"`, `NTP_SERVERS="0.debian.pool.ntp.org 1.debian.pool.ntp.org"`                                                                           | une valeur différente, ou une ligne absente                                                                                          |
| 8     | `code de sortie : 0`                                                                                                                                                                                                                                                                                      | autre code ; le fichier contient `ERREUR` (`grep ERREUR ~/harden-dry-run.txt`)                                                       |
| 9     | `Ce script va, sur ce serveur (app, 172.16.0.220)`, puis les 5 points : SSH « compte debian depuis 102.180.94.121 seulement (05-integris-acces.conf, réécrit, jamais supprimé) », swap de 2G, pare-feu « SSH depuis 102.180.94.121 seulement, 80/443 ouverts », « annulé tout seul au bout de 2 minutes » | `ce serveur n'a pas l'adresse 172.16.0.220`                                                                                          |
| 10    | `05-integris-acces.conf` : `AllowUsers debian@102.180.94.121`, `PermitRootLogin no`, `MaxAuthTries 3`, `LoginGraceTime 20` ; `10-integris.conf` : `PasswordAuthentication yes`, `PermitEmptyPasswords no`, … sans `AllowUsers`                                                                            | `AllowUsers` avec une autre adresse ou un autre compte                                                                               |
| 11    | `flush ruleset`, `set admin` avec `elements = { 102.180.94.121 }`, `set resolvers` avec `{ 172.16.0.28, 8.8.8.8 }`, `policy drop` en entrée, `tcp dport 22 ip saddr @admin ct state new accept`, puis `tcp dport { 80, 443 } accept`                                                                      | `set admin` avec une autre adresse ; pas de `policy drop`                                                                            |
| 12    | `pool 0.debian.pool.ntp.org iburst` et `pool 1.debian.pool.ntp.org iburst` ; fail2ban `bantime = 1h`, `maxretry = 3`, `ignoreip = 127.0.0.1/8 ::1 102.180.94.121`                                                                                                                                         | autre adresse dans `ignoreip`                                                                                                        |
| 13    | la **même** empreinte qu'à la ligne 7 ; dans `sshd_config.d/` vos fichiers seulement (pas de `10-integris.conf`) ; `nft : toujours absent` ; aucune ligne de swap ; `fin des vérifications`                                                                                                               | une empreinte différente, ou un `10-integris.conf` apparu : le dry-run a modifié quelque chose (ne devrait pas arriver), signalez-le |

## Ensuite

Transmettez les sorties des lignes 8 à 13. L'étape 3 sera le vrai `harden.sh app`, avec ses
confirmations : deux sessions SSH ouvertes depuis 102.180.94.121, le test d'une nouvelle session
après le rechargement de SSH, puis la confirmation du pare-feu avant 2 minutes (sinon il se
retire tout seul).
