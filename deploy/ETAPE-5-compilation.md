# Étape 5 : durcissement de compilation-1 puis compilation-2

> **Mise à jour du 2 décembre 2026** : les commandes d'extraction du kit ne touchent plus jamais à
> `/opt/integris/deploy/secrets` (ni `tar`, ni `chown`, ni `chmod`), et le comptage des fichiers
> l'exclut (README 2.1). Les nombres attendus ci-dessous en tiennent compte.

Même modèle que l'étape 4, pour les deux serveurs de compilation, **l'un après l'autre** :
compilation-1 (partie A), puis compilation-2 (partie B), chacun avec un **point d'arrêt** avant
son vrai lancement. La partie C remet en état le réseau de l'hôte d'app-latex et de data-latex
(écart relevé après l'étape 4). Le kit est celui du commit `7d49866`.

latex-dev ne se connecte jamais à la production : tout passe par votre PC, où `ssh prod3`
(compilation-1) et `ssh prod4` (compilation-2) sont configurés comme `ssh prod1` et `ssh prod2`.

## 0. Ce que fait le kit sur un serveur de compilation

- **Entrée** : SSH depuis 102.180.94.121, **rien d'autre** (`role_input` vide). 172.16.0.224
  (latex-dev) refusé avant toute autre règle, **sans exception**.
- **Sortie en `policy drop`** : seuls sortent les réponses, la boucle locale, l'ICMP, le DNS vers
  172.16.0.28 et 8.8.8.8 (53), le NTP par chrony et root (123), le HTTPS par root et `_apt`
  (443 : paquets Debian, dépôts Docker et gVisor, images GHCR), **Redis et MinIO de data-latex**
  (172.16.0.221 : 6379, 9000) et la sauvegarde (172.16.0.224:8443).
- **Docker** : `daemon.json` posé **avant** le paquet Docker, avec `"iptables": false`,
  `"ip-forward": false`, `"bridge": "none"` et le runtime `runsc`. gVisor est installé avant
  Docker. Après l'installation, `TEST réseau Docker` (aucune autre table nftables que
  `inet integris` et celle de fail2ban, pas de `docker0`, aucun réseau en pont, routage coupé) et
  `TEST gVisor` (runsc installé et connu de Docker). Un conteneur jetable sous runsc, sans réseau,
  le vérifie ensuite pour de vrai.
- **Bacs à sable de compilation** : ils démarreront avec les services (README 4), par le proxy
  filtrant du socket Docker (`sandbox-proxy`, lui-même sans réseau), qui refuse tout conteneur
  qui n'est pas exactement en runsc, `--network none`, non root, en lecture seule, sans capacité
  (docs/spec.md, « Socket Docker des serveurs de compilation »). Le worker est en réseau hôte.
  Dès le dry-run, `TEST services` vérifie ces deux modes dans `deploy/compile/compose.yml`.
- **Swap de 2 Go**, `vm.swappiness = 10`.

## 1. Avant de commencer

- **Trois terminaux sur votre PC**, tous depuis 102.180.94.121 : **A** (le script), **B** (session
  de secours ouverte avant le vrai lancement, laissée inactive), **C** (nouvelles sessions).
- **La console Proxmox** du serveur à portée de main (README 8.12 ; dernier recours :
  `sudo nft flush ruleset`).
- **Une commande à la fois** ; jamais plusieurs lignes collées quand un mot de passe peut être
  demandé.

## 2. Depuis votre PC : l'archive, une fois pour les deux serveurs (et la partie C)

Ligne 1 : fabrique l'archive du commit `7d49866` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-7d49866.tar.gz 7d49866 deploy docker/texlive && sha256sum /tmp/integris-kit-7d49866.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-7d49866.tar.gz .
```

Ligne 3 : son empreinte sur votre PC (macOS : `shasum -a 256 …` ; PowerShell : `Get-FileHash …`).

```sh
sha256sum integris-kit-7d49866.tar.gz
```

**Attendu** : la même empreinte aux lignes 1 et 3, puis sur chaque serveur (archive de
98 200 octets, 80 fichiers) :

```
b12b543b3b99420af2b2cf1f16dd5f74c12f5af250bb6621b428a1bac51c9c16
```

**Arrêtez-vous** si une empreinte diffère : refaites la copie et signalez-le.

## Partie A : compilation-1 (`prod3`, 102.204.24.222, privé 172.16.0.222)

### A.1 Depuis votre PC : copie et empreinte

Ligne A1 : la copie sur compilation-1. Mot de passe demandé.

```sh
scp integris-kit-7d49866.tar.gz prod3:
```

Ligne A2 : son empreinte sur compilation-1. Mot de passe demandé.

```sh
ssh prod3 'sha256sum integris-kit-7d49866.tar.gz'
```

### A.2 Terminal A (`ssh prod3`) : kit, inventaire, état, dry-run

Ligne A3 : vérifie l'empreinte sur le serveur.

```sh
echo "b12b543b3b99420af2b2cf1f16dd5f74c12f5af250bb6621b428a1bac51c9c16  integris-kit-7d49866.tar.gz" | sha256sum -c -
```

Ligne A4 : crée `/opt/integris` (échoue s'il existe déjà : rien n'est écrasé), y extrait le kit,
remet les droits, puis compte les fichiers.

```sh
sudo mkdir /opt/integris && sudo tar -xzf integris-kit-7d49866.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne A5 : pose l'inventaire (`-n` : jamais d'écrasement) et affiche les valeurs du durcissement.

```sh
sudo cp -n /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo grep -E '^(COMPILE1_HOSTNAME|COMPILE1_IP|DATA_IP|PRIVATE_NET|ADMIN_IPS|ADMIN_USER|SSH_PASSWORD_LOGIN|DNS_SERVERS|NTP_SERVERS|ISOLATED_IPS|BACKUP_HOST_IP|BACKUP_PORT)=' /opt/integris/deploy/inventory.env
```

Ligne A6 : l'état de la machine avant tout changement.

```sh
hostname; ip -4 -o addr show scope global | awk '{print $2, $4}'; ss -Htn state established '( sport = :22 )'; sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo cat /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo swapon --show; command -v nft docker runsc || echo "nft, docker, runsc : absents"; uname -r; nproc; free -m | sed -n 1,3p; df -h / | tail -1
```

Ligne A7 : **le dry-run de contrôle** et son code de sortie.

```sh
sudo /opt/integris/deploy/common/harden.sh compile1 --dry-run > ~/harden-dry-run-5.txt 2>&1; echo "code de sortie : $?"
```

Ligne A8 : ses tests.

```sh
grep -E 'TEST|ERREUR|ATTENTION' ~/harden-dry-run-5.txt
```

Ligne A9 : l'entrée du pare-feu et les chaînes du rôle.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-5.txt | grep -v '^ *#' | sed -n '/set isolated/,/^  }/p;/chain input/,/^  }/p;/chain role_input/,$p'
```

Ligne A10 : la sortie du pare-feu et le `daemon.json` qui sera posé avant Docker.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-5.txt | grep -v '^ *#' | sed -n '/chain output/,/^  }/p'; sed -n '/^--- \/etc\/docker\/daemon.json/,/^}/p' ~/harden-dry-run-5.txt
```

### A.3 POINT D'ARRÊT : envoyez-moi la sortie des lignes A4 à A10

**Ne lancez pas la suite avant mon accord.** Attendu en bref (détail en A.7) : `79`, les valeurs
de l'inventaire, `compilation-1` et `172.16.0.222/16`, vos sessions depuis 102.180.94.121, le code 0, sept
lignes `TEST`, aucune `ERREUR`.

### A.4 Le vrai `harden.sh compile1` (après mon accord)

Ouvrez le terminal **B** (`ssh prod3`) et laissez-le ouvert, inactif, jusqu'à la fin de A.5.

Ligne A11 (terminal A) : les sessions SSH vues par le serveur, juste avant le lancement.

```sh
ss -Htn state established '( sport = :22 )'
```

Ligne A12 (terminal A) : le lancement, avec le journal dans `~/harden-compile1.log`.

```sh
sudo /opt/integris/deploy/common/harden.sh compile1 2>&1 | tee ~/harden-compile1.log
```

Le script s'arrête trois fois pour vous :

1. **Le plan**, puis `Tapez « oui » pour continuer :` → `oui`.
2. **Paquets**, puis **SSH** : `SSH est rechargé…`, `La nouvelle session de debian fonctionne ?`.
   Terminal **C** : `ssh prod3 'echo nouvelle session OK'`, mot de passe ; attendu
   `nouvelle session OK` ; revenez dans A et tapez `oui` **dans la minute et 50 secondes**. Si C
   échoue : `non` dans A (sans réponse, SSH revient seul au bout de 2 minutes), arrêtez-vous.
3. **Réglages du système** (swap de 2 Go), puis **le pare-feu** : cinq `TEST … : OK` (isolement,
   sauvegarde, entrée, sortie, services), `session SSH depuis 102.180.94.121 : dans ADMIN_IPS`,
   puis `Le pare-feu est appliqué…` et `La nouvelle session SSH fonctionne ?`. Terminal **C** :
   `ssh prod3 'echo nouvelle session OK'` ; revenez dans A et tapez `oui` **dans la minute et
   50 secondes**. Une `ATTENTION … HORS de ADMIN_IPS` ou une `ERREUR` avant : rien n'est appliqué.
   Si C échoue : ne tapez rien, le pare-feu d'avant (aucun) revient au bout de 2 minutes.
4. **gVisor puis Docker** à travers le pare-feu de sortie (quelques minutes), puis
   `TEST réseau Docker : … OK`, `TEST gVisor : runsc version … : OK`, `Terminé`, la liste des ports
   et `ports d'écoute hors boucle locale : conformes au rôle compile`.

Si un terminal se ferme pendant le script : attendez 2 minutes, rouvrez `ssh prod3`. Si plus rien
ne passe après 3 minutes : console Proxmox, README 8.12.

### A.5 Vérifications (terminal A)

Ligne A13 : **juste après la ligne A12**, le code de sortie et les lignes à relire.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|conformes|Terminé' ~/harden-compile1.log
```

Ligne A14 : pare-feu, politiques, tables, minuteurs.

```sh
sudo nft list tables; sudo nft list ruleset | grep -c 'policy drop'; sudo nft list set inet integris isolated | grep elements; sudo nft list chain inet integris role_input; sudo nft list chain inet integris role_output | grep accept; systemctl list-timers --all 'integris-*' --no-pager
```

Ligne A15 : SSH et fail2ban.

```sh
ls /etc/ssh/sshd_config.d/; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin|passwordauthentication|maxauthtries|logingracetime) '; sudo fail2ban-client status sshd | tail -3
```

Ligne A16 : swap, noyau, résolution, heure, noms internes.

```sh
sudo swapon --show; sysctl vm.swappiness net.ipv4.ip_forward; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; grep latex.internal /etc/hosts
```

Ligne A17 : Docker sans réseau à lui, et les ports d'écoute.

```sh
sudo cat /etc/docker/daemon.json; systemctl is-active docker; ip -br link show docker0 2>&1 | tail -1; sudo docker network ls; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'
```

Ligne A18 : **gVisor pour de vrai** : un conteneur jetable sous runsc, sans réseau. L'image
busybox (épinglée par empreinte, téléchargée par Docker en 443) est supprimée juste après.

```sh
runsc --version | head -1; sudo docker run --rm --runtime=runsc --network=none busybox@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec sh -c 'dmesg | head -1; ip -o link | cut -d" " -f2'; sudo docker image rm busybox@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec
```

Ligne A19 : le noyau installé, en attente du redémarrage.

```sh
uname -r; ls /boot/vmlinuz-*; cat /var/run/reboot-required 2>/dev/null || echo "pas de redémarrage demandé"
```

Ligne A20, **depuis votre PC** (terminal C) : root est refusé (tapez n'importe quoi au mot de
passe).

```sh
ssh root@102.204.24.222
```

### A.6 Redémarrage final et contrôle

Ligne A21 (terminal A) : le redémarrage ; les terminaux A et B se ferment.

```sh
sudo systemctl reboot
```

Attendez 1 à 2 minutes, puis depuis votre PC : `ssh prod3` (mot de passe).

Ligne A22 : tout est-il revenu seul ?

```sh
uname -r; systemctl is-active nftables fail2ban chrony docker ssh; sudo nft list tables; sudo nft list ruleset | grep -c 'policy drop'; ip -br link show docker0 2>&1 | tail -1; sudo swapon --show; sysctl vm.swappiness; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin) '
```

Ligne A23 : noms internes, résolution, heure, ports, minuteurs, gVisor.

```sh
grep latex.internal /etc/hosts; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'; systemctl list-timers --all 'integris-*' --no-pager; sudo docker info --format '{{json .Runtimes}}'
```

### A.7 Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Arrêtez-vous si…                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A2    | l'empreinte du début (`b12b543b3b99420a…`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | une autre empreinte                                                                       |
| A3    | `integris-kit-7d49866.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `FAILED`                                                                                  |
| A4    | aucun message, puis `79`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `File exists` (un kit est déjà là : signalez-le) ; autre nombre                           |
| A5    | `COMPILE1_HOSTNAME=compilation-1`, `DATA_IP=172.16.0.221`, `COMPILE1_IP=172.16.0.222`, `PRIVATE_NET=172.16.0.0/16`, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian`, `SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS="172.16.0.28 8.8.8.8"`, `NTP_SERVERS="0.debian.pool.ntp.org 1.debian.pool.ntp.org"`, `ISOLATED_IPS=172.16.0.224`, `BACKUP_HOST_IP=172.16.0.224`, `BACKUP_PORT=8443`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | une valeur différente ou absente                                                          |
| A6    | `compilation-1` ; une interface avec `172.16.0.222/16` ; une ou deux lignes `… 172.16.0.222:22 102.180.94.121:<port>` ; votre `05-integris-acces.conf` (`AllowUsers debian@102.180.94.121`, `PermitRootLogin no`, `MaxAuthTries 3`, `LoginGraceTime 20`) ; pas de swap ; `nft, docker, runsc : absents` ; le noyau actuel ; `8` processeurs ; environ 7 800 Mo ; environ 59 Go de disque                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | un autre nom ou une autre adresse ; une session venant d'ailleurs ; un `05` différent     |
| A7    | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | autre code                                                                                |
| A8    | sept lignes : `TEST isolement : rien de nouveau n'entre depuis 172.16.0.224 (latex-dev), avant toute autre règle, sans exception : OK` ; `TEST sauvegarde : sortie vers 172.16.0.224:8443 autorisée, tout le reste refusé (policy drop) : OK` ; `TEST entrée : SSH depuis 102.180.94.121 ; rien d'autre : OK` ; `TEST sortie : policy drop ; seuls sortent : les réponses, la boucle locale, ICMP, DNS vers 172.16.0.28, 8.8.8.8 (53), NTP par chrony et root (123), HTTPS par root et _apt (443 : paquets Debian, dépôts Docker et gVisor, images GHCR), Redis et MinIO de 172.16.0.221 (6379, 9000), la sauvegarde 172.16.0.224:8443 : OK` ; `TEST services : sandbox-proxy none, worker host ; aucun port publié ; aucun service qui écoute ; bacs à sable sans réseau : OK` ; `TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application` ; `TEST réseau Docker : vérifié après l'installation (tables nft, docker0, réseaux Docker, routage)` | une `ERREUR`, une `ATTENTION`, un `TEST` absent                                           |
| A9    | `set isolated` `{ 172.16.0.224 }` ; `chain input` en `policy drop`, les deux lignes `@isolated` juste après `ct state invalid drop`, puis ICMP, `tcp dport 22 ip saddr @admin ct state new accept`, `jump role_input` ; `role_input` **vide** ; `role_isolated` vide ; `role_output` : `ip daddr 172.16.0.221 tcp dport { 6379, 9000 } accept` puis `ip daddr 172.16.0.224 tcp dport 8443 accept`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | une règle `accept` dans `role_input` ou `role_isolated`                                   |
| A10   | `chain output` en `policy drop` : `oif lo accept`, `ct state established,related accept`, ICMP, `ip daddr @resolvers … th dport 53 accept`, `meta skuid { 0, _chrony } udp dport 123 accept`, `meta skuid { 0, _apt } tcp dport 443 accept`, `jump role_output` ; puis `daemon.json` avec `"iptables": false`, `"ip6tables": false`, `"ip-forward": false`, `"bridge": "none"` et `"runtimes": { "runsc": { "path": "/usr/bin/runsc" } }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `policy accept` ; une autre sortie ; `"bridge": "none"` absent                            |
| A11   | deux lignes `… 172.16.0.222:22 102.180.94.121:<port>` (A et B)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | une autre adresse : ne lancez pas A12                                                     |
| A12   | les quatre temps de A.4, `oui` trois fois, `nouvelle session OK` deux fois dans C, `Terminé`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | une `ERREUR` : notez-la, ne relancez pas                                                  |
| A13   | `code de sortie : 0` ; sept `TEST … OK` : isolement, sauvegarde, entrée, sortie, services, `TEST réseau Docker : tables nftables inet integris (et f2b-table de fail2ban) seulement, pas de docker0, aucun réseau Docker en pont, routage coupé : OK`, `TEST gVisor : runsc version … : OK` ; `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ; `Terminé` ; `ports d'écoute hors boucle locale : conformes au rôle compile`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une `ATTENTION` ou une `ERREUR`                                                           |
| A14   | `table inet integris` (et peut-être `table inet f2b-table`), rien d'autre ; `3` ; `elements = { 172.16.0.224 }` ; `chain role_input` vide ; les deux règles de `role_output` ; pas de minuteur `integris-ssh-rollback` ni `integris-nft-rollback`, mais `integris-docker-cleanup.timer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | une table `ip filter`, `ip nat` ou `ip6 nat` ; un minuteur de retour arrière encore listé |
| A15   | `05-integris-acces.conf` et `10-integris.conf` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`, `passwordauthentication yes`, `maxauthtries 3`, `logingracetime 20` ; fail2ban répond                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `allowusers` avec une autre adresse                                                       |
| A16   | `/swapfile file 2G` ; `vm.swappiness = 10`, `net.ipv4.ip_forward = 0` ; `-LLMNR` et `-mDNS` ; une source NTP `^*` ou `^+` ; `172.16.0.221 data.latex.internal` et `172.16.0.224 backup.latex.internal`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | aucune source NTP après 5 minutes                                                         |
| A17   | le `daemon.json` de la ligne A10 ; `active` ; `Device "docker0" does not exist.` ; réseaux Docker `host` et `none` seulement ; seulement `sshd` sur le port 22                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `docker0` présent ; un réseau `bridge` ; un autre port                                    |
| A18   | `runsc version release-…` ; `[    0.000000] Starting gVisor...` ; `lo:` seul (aucune autre interface : pas de réseau) ; puis `Untagged:` et `Deleted:`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | une erreur de `runsc` ; une interface autre que `lo`                                      |
| A19   | le noyau actuel ; un noyau plus récent dans `/boot` ; `*** System restart required ***` ou la liste des paquets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | rien de plus récent : redémarrez quand même                                               |
| A20   | `Permission denied`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | une session root qui s'ouvre                                                              |
| A22   | le **nouveau** noyau ; `active` cinq fois ; `table inet integris` (et peut-être `f2b-table`) seulement ; `3` ; `Device "docker0" does not exist.` ; `/swapfile file 2G` ; `vm.swappiness = 10` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | un service `inactive` ou `failed` ; une autre table ; `docker0`                           |
| A23   | les deux noms `*.latex.internal` ; `-LLMNR -mDNS` ; une source NTP `^*` ; seulement `sshd` sur le port 22 ; seul `integris-docker-cleanup.timer` ; un runtime `runsc` dans la liste                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | un nom disparu ; `runsc` absent                                                           |

**Envoyez-moi ensuite les sorties des lignes A13 à A23.**

## Partie B : compilation-2 (`prod4`, 102.204.24.223, privé 172.16.0.223)

Faites cette partie seulement une fois la partie A terminée et ses sorties validées.

### B.1 Depuis votre PC : copie et empreinte

Ligne B1 : la copie sur compilation-2. Mot de passe demandé.

```sh
scp integris-kit-7d49866.tar.gz prod4:
```

Ligne B2 : son empreinte sur compilation-2. Mot de passe demandé.

```sh
ssh prod4 'sha256sum integris-kit-7d49866.tar.gz'
```

### B.2 Terminal A (`ssh prod4`) : kit, inventaire, état, dry-run

Ligne B3 : vérifie l'empreinte sur le serveur.

```sh
echo "b12b543b3b99420af2b2cf1f16dd5f74c12f5af250bb6621b428a1bac51c9c16  integris-kit-7d49866.tar.gz" | sha256sum -c -
```

Ligne B4 : crée `/opt/integris` (échoue s'il existe déjà : rien n'est écrasé), y extrait le kit,
remet les droits, puis compte les fichiers.

```sh
sudo mkdir /opt/integris && sudo tar -xzf integris-kit-7d49866.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne B5 : pose l'inventaire (`-n` : jamais d'écrasement) et affiche les valeurs du durcissement.

```sh
sudo cp -n /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo grep -E '^(COMPILE2_HOSTNAME|COMPILE2_IP|DATA_IP|PRIVATE_NET|ADMIN_IPS|ADMIN_USER|SSH_PASSWORD_LOGIN|DNS_SERVERS|NTP_SERVERS|ISOLATED_IPS|BACKUP_HOST_IP|BACKUP_PORT)=' /opt/integris/deploy/inventory.env
```

Ligne B6 : l'état de la machine avant tout changement.

```sh
hostname; ip -4 -o addr show scope global | awk '{print $2, $4}'; ss -Htn state established '( sport = :22 )'; sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo cat /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo swapon --show; command -v nft docker runsc || echo "nft, docker, runsc : absents"; uname -r; nproc; free -m | sed -n 1,3p; df -h / | tail -1
```

Ligne B7 : **le dry-run de contrôle** et son code de sortie.

```sh
sudo /opt/integris/deploy/common/harden.sh compile2 --dry-run > ~/harden-dry-run-5.txt 2>&1; echo "code de sortie : $?"
```

Ligne B8 : ses tests.

```sh
grep -E 'TEST|ERREUR|ATTENTION' ~/harden-dry-run-5.txt
```

Ligne B9 : l'entrée du pare-feu et les chaînes du rôle.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-5.txt | grep -v '^ *#' | sed -n '/set isolated/,/^  }/p;/chain input/,/^  }/p;/chain role_input/,$p'
```

Ligne B10 : la sortie du pare-feu et le `daemon.json` qui sera posé avant Docker.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-5.txt | grep -v '^ *#' | sed -n '/chain output/,/^  }/p'; sed -n '/^--- \/etc\/docker\/daemon.json/,/^}/p' ~/harden-dry-run-5.txt
```

### B.3 POINT D'ARRÊT : envoyez-moi la sortie des lignes B4 à B10

**Ne lancez pas la suite avant mon accord.** Attendu en bref (détail en B.7) : `79`, les valeurs
de l'inventaire, `compilation-2` et `172.16.0.223/16`, vos sessions depuis 102.180.94.121, le code 0, sept
lignes `TEST`, aucune `ERREUR`.

### B.4 Le vrai `harden.sh compile2` (après mon accord)

Ouvrez le terminal **B** (`ssh prod4`) et laissez-le ouvert, inactif, jusqu'à la fin de B.5.

Ligne B11 (terminal A) : les sessions SSH vues par le serveur, juste avant le lancement.

```sh
ss -Htn state established '( sport = :22 )'
```

Ligne B12 (terminal A) : le lancement, avec le journal dans `~/harden-compile2.log`.

```sh
sudo /opt/integris/deploy/common/harden.sh compile2 2>&1 | tee ~/harden-compile2.log
```

Le script s'arrête trois fois pour vous :

1. **Le plan**, puis `Tapez « oui » pour continuer :` → `oui`.
2. **Paquets**, puis **SSH** : `SSH est rechargé…`, `La nouvelle session de debian fonctionne ?`.
   Terminal **C** : `ssh prod4 'echo nouvelle session OK'`, mot de passe ; attendu
   `nouvelle session OK` ; revenez dans A et tapez `oui` **dans la minute et 50 secondes**. Si C
   échoue : `non` dans A (sans réponse, SSH revient seul au bout de 2 minutes), arrêtez-vous.
3. **Réglages du système** (swap de 2 Go), puis **le pare-feu** : cinq `TEST … : OK` (isolement,
   sauvegarde, entrée, sortie, services), `session SSH depuis 102.180.94.121 : dans ADMIN_IPS`,
   puis `Le pare-feu est appliqué…` et `La nouvelle session SSH fonctionne ?`. Terminal **C** :
   `ssh prod4 'echo nouvelle session OK'` ; revenez dans A et tapez `oui` **dans la minute et
   50 secondes**. Une `ATTENTION … HORS de ADMIN_IPS` ou une `ERREUR` avant : rien n'est appliqué.
   Si C échoue : ne tapez rien, le pare-feu d'avant (aucun) revient au bout de 2 minutes.
4. **gVisor puis Docker** à travers le pare-feu de sortie (quelques minutes), puis
   `TEST réseau Docker : … OK`, `TEST gVisor : runsc version … : OK`, `Terminé`, la liste des ports
   et `ports d'écoute hors boucle locale : conformes au rôle compile`.

Si un terminal se ferme pendant le script : attendez 2 minutes, rouvrez `ssh prod4`. Si plus rien
ne passe après 3 minutes : console Proxmox, README 8.12.

### B.5 Vérifications (terminal A)

Ligne B13 : **juste après la ligne B12**, le code de sortie et les lignes à relire.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|conformes|Terminé' ~/harden-compile2.log
```

Ligne B14 : pare-feu, politiques, tables, minuteurs.

```sh
sudo nft list tables; sudo nft list ruleset | grep -c 'policy drop'; sudo nft list set inet integris isolated | grep elements; sudo nft list chain inet integris role_input; sudo nft list chain inet integris role_output | grep accept; systemctl list-timers --all 'integris-*' --no-pager
```

Ligne B15 : SSH et fail2ban.

```sh
ls /etc/ssh/sshd_config.d/; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin|passwordauthentication|maxauthtries|logingracetime) '; sudo fail2ban-client status sshd | tail -3
```

Ligne B16 : swap, noyau, résolution, heure, noms internes.

```sh
sudo swapon --show; sysctl vm.swappiness net.ipv4.ip_forward; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; grep latex.internal /etc/hosts
```

Ligne B17 : Docker sans réseau à lui, et les ports d'écoute.

```sh
sudo cat /etc/docker/daemon.json; systemctl is-active docker; ip -br link show docker0 2>&1 | tail -1; sudo docker network ls; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'
```

Ligne B18 : **gVisor pour de vrai** : un conteneur jetable sous runsc, sans réseau. L'image
busybox (épinglée par empreinte, téléchargée par Docker en 443) est supprimée juste après.

```sh
runsc --version | head -1; sudo docker run --rm --runtime=runsc --network=none busybox@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec sh -c 'dmesg | head -1; ip -o link | cut -d" " -f2'; sudo docker image rm busybox@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec
```

Ligne B19 : le noyau installé, en attente du redémarrage.

```sh
uname -r; ls /boot/vmlinuz-*; cat /var/run/reboot-required 2>/dev/null || echo "pas de redémarrage demandé"
```

Ligne B20, **depuis votre PC** (terminal C) : root est refusé (tapez n'importe quoi au mot de
passe).

```sh
ssh root@102.204.24.223
```

### B.6 Redémarrage final et contrôle

Ligne B21 (terminal A) : le redémarrage ; les terminaux A et B se ferment.

```sh
sudo systemctl reboot
```

Attendez 1 à 2 minutes, puis depuis votre PC : `ssh prod4` (mot de passe).

Ligne B22 : tout est-il revenu seul ?

```sh
uname -r; systemctl is-active nftables fail2ban chrony docker ssh; sudo nft list tables; sudo nft list ruleset | grep -c 'policy drop'; ip -br link show docker0 2>&1 | tail -1; sudo swapon --show; sysctl vm.swappiness; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin) '
```

Ligne B23 : noms internes, résolution, heure, ports, minuteurs, gVisor.

```sh
grep latex.internal /etc/hosts; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'; systemctl list-timers --all 'integris-*' --no-pager; sudo docker info --format '{{json .Runtimes}}'
```

### B.7 Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Arrêtez-vous si…                                                                          |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| B2    | l'empreinte du début (`b12b543b3b99420a…`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | une autre empreinte                                                                       |
| B3    | `integris-kit-7d49866.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `FAILED`                                                                                  |
| B4    | aucun message, puis `79`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | `File exists` (un kit est déjà là : signalez-le) ; autre nombre                           |
| B5    | `COMPILE2_HOSTNAME=compilation-2`, `DATA_IP=172.16.0.221`, `COMPILE2_IP=172.16.0.223`, `PRIVATE_NET=172.16.0.0/16`, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian`, `SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS="172.16.0.28 8.8.8.8"`, `NTP_SERVERS="0.debian.pool.ntp.org 1.debian.pool.ntp.org"`, `ISOLATED_IPS=172.16.0.224`, `BACKUP_HOST_IP=172.16.0.224`, `BACKUP_PORT=8443`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | une valeur différente ou absente                                                          |
| B6    | `compilation-2` ; une interface avec `172.16.0.223/16` ; une ou deux lignes `… 172.16.0.223:22 102.180.94.121:<port>` ; votre `05-integris-acces.conf` (`AllowUsers debian@102.180.94.121`, `PermitRootLogin no`, `MaxAuthTries 3`, `LoginGraceTime 20`) ; pas de swap ; `nft, docker, runsc : absents` ; le noyau actuel ; `8` processeurs ; environ 7 800 Mo ; environ 59 Go de disque                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | un autre nom ou une autre adresse ; une session venant d'ailleurs ; un `05` différent     |
| B7    | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | autre code                                                                                |
| B8    | sept lignes : `TEST isolement : rien de nouveau n'entre depuis 172.16.0.224 (latex-dev), avant toute autre règle, sans exception : OK` ; `TEST sauvegarde : sortie vers 172.16.0.224:8443 autorisée, tout le reste refusé (policy drop) : OK` ; `TEST entrée : SSH depuis 102.180.94.121 ; rien d'autre : OK` ; `TEST sortie : policy drop ; seuls sortent : les réponses, la boucle locale, ICMP, DNS vers 172.16.0.28, 8.8.8.8 (53), NTP par chrony et root (123), HTTPS par root et _apt (443 : paquets Debian, dépôts Docker et gVisor, images GHCR), Redis et MinIO de 172.16.0.221 (6379, 9000), la sauvegarde 172.16.0.224:8443 : OK` ; `TEST services : sandbox-proxy none, worker host ; aucun port publié ; aucun service qui écoute ; bacs à sable sans réseau : OK` ; `TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application` ; `TEST réseau Docker : vérifié après l'installation (tables nft, docker0, réseaux Docker, routage)` | une `ERREUR`, une `ATTENTION`, un `TEST` absent                                           |
| B9    | `set isolated` `{ 172.16.0.224 }` ; `chain input` en `policy drop`, les deux lignes `@isolated` juste après `ct state invalid drop`, puis ICMP, `tcp dport 22 ip saddr @admin ct state new accept`, `jump role_input` ; `role_input` **vide** ; `role_isolated` vide ; `role_output` : `ip daddr 172.16.0.221 tcp dport { 6379, 9000 } accept` puis `ip daddr 172.16.0.224 tcp dport 8443 accept`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | une règle `accept` dans `role_input` ou `role_isolated`                                   |
| B10   | `chain output` en `policy drop` : `oif lo accept`, `ct state established,related accept`, ICMP, `ip daddr @resolvers … th dport 53 accept`, `meta skuid { 0, _chrony } udp dport 123 accept`, `meta skuid { 0, _apt } tcp dport 443 accept`, `jump role_output` ; puis `daemon.json` avec `"iptables": false`, `"ip6tables": false`, `"ip-forward": false`, `"bridge": "none"` et `"runtimes": { "runsc": { "path": "/usr/bin/runsc" } }`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `policy accept` ; une autre sortie ; `"bridge": "none"` absent                            |
| B11   | deux lignes `… 172.16.0.223:22 102.180.94.121:<port>` (A et B)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | une autre adresse : ne lancez pas B12                                                     |
| B12   | les quatre temps de B.4, `oui` trois fois, `nouvelle session OK` deux fois dans C, `Terminé`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | une `ERREUR` : notez-la, ne relancez pas                                                  |
| B13   | `code de sortie : 0` ; sept `TEST … OK` : isolement, sauvegarde, entrée, sortie, services, `TEST réseau Docker : tables nftables inet integris (et f2b-table de fail2ban) seulement, pas de docker0, aucun réseau Docker en pont, routage coupé : OK`, `TEST gVisor : runsc version … : OK` ; `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ; `Terminé` ; `ports d'écoute hors boucle locale : conformes au rôle compile`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une `ATTENTION` ou une `ERREUR`                                                           |
| B14   | `table inet integris` (et peut-être `table inet f2b-table`), rien d'autre ; `3` ; `elements = { 172.16.0.224 }` ; `chain role_input` vide ; les deux règles de `role_output` ; pas de minuteur `integris-ssh-rollback` ni `integris-nft-rollback`, mais `integris-docker-cleanup.timer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | une table `ip filter`, `ip nat` ou `ip6 nat` ; un minuteur de retour arrière encore listé |
| B15   | `05-integris-acces.conf` et `10-integris.conf` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`, `passwordauthentication yes`, `maxauthtries 3`, `logingracetime 20` ; fail2ban répond                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `allowusers` avec une autre adresse                                                       |
| B16   | `/swapfile file 2G` ; `vm.swappiness = 10`, `net.ipv4.ip_forward = 0` ; `-LLMNR` et `-mDNS` ; une source NTP `^*` ou `^+` ; `172.16.0.221 data.latex.internal` et `172.16.0.224 backup.latex.internal`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | aucune source NTP après 5 minutes                                                         |
| B17   | le `daemon.json` de la ligne B10 ; `active` ; `Device "docker0" does not exist.` ; réseaux Docker `host` et `none` seulement ; seulement `sshd` sur le port 22                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `docker0` présent ; un réseau `bridge` ; un autre port                                    |
| B18   | `runsc version release-…` ; `[    0.000000] Starting gVisor...` ; `lo:` seul (aucune autre interface : pas de réseau) ; puis `Untagged:` et `Deleted:`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | une erreur de `runsc` ; une interface autre que `lo`                                      |
| B19   | le noyau actuel ; un noyau plus récent dans `/boot` ; `*** System restart required ***` ou la liste des paquets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | rien de plus récent : redémarrez quand même                                               |
| B20   | `Permission denied`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | une session root qui s'ouvre                                                              |
| B22   | le **nouveau** noyau ; `active` cinq fois ; `table inet integris` (et peut-être `f2b-table`) seulement ; `3` ; `Device "docker0" does not exist.` ; `/swapfile file 2G` ; `vm.swappiness = 10` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | un service `inactive` ou `failed` ; une autre table ; `docker0`                           |
| B23   | les deux noms `*.latex.internal` ; `-LLMNR -mDNS` ; une source NTP `^*` ; seulement `sshd` sur le port 22 ; seul `integris-docker-cleanup.timer` ; un runtime `runsc` dans la liste                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | un nom disparu ; `runsc` absent                                                           |

**Envoyez-moi ensuite les sorties des lignes B13 à B23.**

## Partie C : remise en état du réseau de l'hôte sur app-latex puis data-latex

Sur ces deux serveurs, durcis avant la correction, le premier `dockerd` avait créé ses tables
iptables-nft et `docker0` (README 8.13). Le redémarrage a effacé les tables, mais `docker0`
revient à chaque démarrage tant que `daemon.json` n'a pas `"bridge": "none"`. Le script
`ops/docker-network-fix.sh` corrige sans redémarrer : il pose le nouveau `daemon.json`, redémarre
Docker (aucun conteneur ne tourne encore), supprime `docker0`, recharge `/etc/nftables.conf` si
une table en trop est présente, puis lance le `TEST réseau Docker`. Le pare-feu rechargé est
celui déjà confirmé : les sessions ouvertes continuent. Faites app-latex (`prod1`, rôle `app`),
puis data-latex (`prod2`, rôle `data`) : mêmes lignes, en remplaçant `prod1` par `prod2` et `app`
par `data`.

Ligne C1 (PC) : la copie. Mot de passe demandé.

```sh
scp integris-kit-7d49866.tar.gz prod1:
```

Ligne C2 (`ssh prod1`) : empreinte, extraction par-dessus le kit en place, droits, nombre de
fichiers, inventaire inchangé.

```sh
echo "b12b543b3b99420af2b2cf1f16dd5f74c12f5af250bb6621b428a1bac51c9c16  integris-kit-7d49866.tar.gz" | sha256sum -c - && sudo tar -xzf integris-kit-7d49866.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne C3 : l'état actuel et le test, **sans rien changer**.

```sh
sudo /opt/integris/deploy/ops/docker-network-fix.sh app --dry-run
```

Ligne C4 : la remise en état ; tapez `oui` à la question.

```sh
sudo /opt/integris/deploy/ops/docker-network-fix.sh app
```

Ligne C5 : le contrôle.

```sh
sudo nft list tables; ip -br link show docker0 2>&1 | tail -1; sudo docker network ls; sudo nft list ruleset | grep -c 'policy drop'; systemctl is-active docker fail2ban nftables
```

| Ligne | Attendu                                                                                                                                                                                                                                                                               | Arrêtez-vous si…                                                                                                  |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| C2    | `integris-kit-7d49866.tar.gz: OK`, puis `80` (le kit hors `secrets` et `inventory.env`), puis `inventaire identique`                                                                                                                                                                  | `FAILED`, autre nombre, une ligne `<` ou `>`                                                                      |
| C3    | l'état actuel : `table inet integris` (et peut-être `f2b-table`), `docker0` présent et `DOWN`, le réseau `bridge`, `0 en cours`, `daemon.json` différent du kit par `"bridge": "none"` ; les lignes `ATTENTION` du test qui décrivent ces écarts ; `--dry-run : rien n'a été modifié` | une table `ip filter` ou `ip nat` alors que le serveur a redémarré depuis : signalez-le ; des conteneurs en cours |
| C4    | `docker0 supprimé` ; `TEST réseau Docker : … OK` ; `Réseau de l'hôte conforme au kit.`                                                                                                                                                                                                | une `ERREUR`                                                                                                      |
| C5    | `table inet integris` (et peut-être `f2b-table`) ; `Device "docker0" does not exist.` ; réseaux `host` et `none` seulement ; `2` sur app-latex, `3` sur data-latex ; `active` trois fois                                                                                              | `docker0` ; un réseau `bridge` ; une autre table                                                                  |

Au prochain redémarrage, rien ne doit revenir : `docker-network-fix.sh <rôle> --dry-run` doit
alors afficher `TEST réseau Docker : … OK`.

## Ensuite

Transmettez, pour chaque serveur, les sorties demandées. Viendra ensuite la mise en place des
services, en commençant par data-latex (certificat interne, secrets, PostgreSQL, Redis, MinIO).
