# Étape 4 : durcissement de data-latex (102.204.24.221, privé 172.16.0.221)

> **Mise à jour du 2 décembre 2026** : les commandes d'extraction du kit ne touchent plus jamais à
> `/opt/integris/deploy/secrets` (ni `tar`, ni `chown`, ni `chmod`), et le comptage des fichiers
> l'exclut (README 2.1). Les nombres attendus ci-dessous en tiennent compte.

Même modèle que l'étape 3 sur app-latex, en un seul document. On pose d'abord le kit et
l'inventaire, puis on lance un dry-run de contrôle, puis **on s'arrête** : vous m'envoyez sa
sortie. Seulement après mon accord : le vrai `harden.sh data`, les vérifications, puis un
redémarrage final, le noyau étant mis à jour au passage.

Le kit est celui du commit `00c5879`. Par rapport à l'étape 3, il ajoute deux tests, déjà
présents au dry-run : `TEST entrée` (qui entre, sur quel port) et `TEST sortie` (la politique de
sortie et la liste exacte de ce qui sort). PostgreSQL, Redis et MinIO **ne démarrent pas** à cette
étape : elle ne fait que durcir la machine, et seul le port 22 écoutera à la fin.

latex-dev ne se connecte jamais à la production : tout passe par votre PC, où `ssh prod2`
(data-latex, par mot de passe) est configuré comme `ssh prod1`.

## 0. Ce qui diffère d'app-latex

- **Sortie en `policy drop`** : seuls sortent les réponses, la boucle locale, l'ICMP, le DNS vers
  172.16.0.28 et 8.8.8.8 (53), le NTP par chrony et root (123), le HTTPS par root et `_apt`
  (443 : paquets Debian, dépôt et images Docker) et la sauvegarde vers 172.16.0.224:8443. Vérifié
  en conteneur avec ces règles : `apt-get update` en HTTPS (le script passe les sources Debian en
  HTTPS avant) et la clé du dépôt Docker passent ; un autre compte, le HTTP en clair et le SSH
  sortant sont bloqués.
- **Entrée** : SSH depuis 102.180.94.121 ; 5432 (PostgreSQL), 6379 (Redis) et 9000 (MinIO)
  depuis app-latex (172.16.0.220) ; 6379 et 9000 seulement depuis les deux workers
  (172.16.0.222, 172.16.0.223), qui n'ont pas besoin de la base. Rien depuis 172.16.0.224
  (latex-dev), **sans exception**.
- **Swap de 4 Go** (2 Go ailleurs).
- **Trois chaînes en `policy drop`** : entrée, transit et sortie (deux sur app-latex).

## 1. Mémoire prévue (3,8 Go et 4 Go de swap)

Ces services démarreront à l'étape suivante (`deploy/README.md` 3.3). Les plafonds sont fixés
dans `deploy/data/compose.yml` :

| Service                | Plafond du conteneur        | Réglages dedans                                                                                                                                                                  | Usage                             |
| ---------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| PostgreSQL 18          | 1,4 Go (`mem_limit: 1400m`) | `shared_buffers` 384 Mo, `work_mem` 8 Mo, `maintenance_work_mem` 96 Mo, 60 connexions au plus, `effective_cache_size` 1 Go (estimation du cache du système, pas une réservation) | base de l'application             |
| Redis 8                | 640 Mo (`mem_limit: 640m`)  | données plafonnées à 384 Mo (`maxmemory`) ; le reste couvre la copie lors de la réécriture de l'AOF                                                                              | sessions, files, limites de débit |
| MinIO                  | 1 Go (`mem_limit: 1g`)      | `GOMEMLIMIT` 800 Mio : Go libère sa mémoire avant d'atteindre le plafond                                                                                                         | fichiers, PDF, caches             |
| **Total des plafonds** | **≈ 3,0 Go**                |                                                                                                                                                                                  |                                   |
| Reste                  | ≈ 0,75 Go                   | système, Docker, journald, fail2ban, sauvegarde de la nuit (`pg_dump`, restic) et cache des fichiers                                                                             |                                   |
| Swap                   | 4 Go, `vm.swappiness = 10`  | filet de sécurité, pas de la mémoire de travail : le noyau n'y envoie des pages qu'en cas de manque réel                                                                         |                                   |

Les plafonds sont des maximums, pas des réservations : au repos, la bêta en consomme bien moins.
Sans `memswap_limit`, Docker laisse chaque conteneur déborder en swap d'autant que son plafond :
un pic passe donc par le swap au lieu d'un arrêt brutal par manque de mémoire. Un usage durable
du swap (`free -m`, colonne `used` de `Swap`) signale qu'il faut plus de mémoire, pas un réglage.

## 2. Avant de commencer

- **Trois terminaux sur votre PC**, tous depuis 102.180.94.121 : **A** (le script), **B** (session
  de secours ouverte avant le vrai lancement, laissée inactive), **C** (nouvelles sessions,
  `ssh prod2`).
- **La console Proxmox** de data-latex à portée de main (README 8.12 ; dernier recours :
  `sudo nft flush ruleset`).
- **Une commande à la fois** ; jamais plusieurs lignes collées quand un mot de passe peut être
  demandé.

## 3. Depuis votre PC : archive et transfert

Ligne 1 : fabrique l'archive du commit `00c5879` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-00c5879.tar.gz 00c5879 deploy docker/texlive && sha256sum /tmp/integris-kit-00c5879.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-00c5879.tar.gz .
```

Ligne 3 : son empreinte sur votre PC (macOS : `shasum -a 256 …` ; PowerShell : `Get-FileHash …`).

```sh
sha256sum integris-kit-00c5879.tar.gz
```

Ligne 4 : la copie sur data-latex. Mot de passe demandé.

```sh
scp integris-kit-00c5879.tar.gz prod2:
```

Ligne 5 : son empreinte sur data-latex. Mot de passe demandé.

```sh
ssh prod2 'sha256sum integris-kit-00c5879.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 89 239 octets, 76 fichiers) :

```
9d22e0846e66ccd7339239a16e9e3417bf2a006cdda17432550ef4e62d7af45a
```

**Arrêtez-vous** si une empreinte diffère : refaites la copie et signalez-le.

## 4. Terminal A (`ssh prod2`) : kit, inventaire, état, dry-run

Ligne 6 : vérifie l'empreinte sur le serveur.

```sh
echo "9d22e0846e66ccd7339239a16e9e3417bf2a006cdda17432550ef4e62d7af45a  integris-kit-00c5879.tar.gz" | sha256sum -c -
```

Ligne 7 : crée `/opt/integris` (échoue si le dossier existe déjà : rien n'est écrasé), y extrait
le kit, remet les droits, puis compte les fichiers.

```sh
sudo mkdir /opt/integris && sudo tar -xzf integris-kit-00c5879.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 8 : pose l'inventaire (`-n` : jamais d'écrasement) et affiche les valeurs du durcissement.

```sh
sudo cp -n /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo grep -E '^(DATA_HOSTNAME|DATA_IP|APP_IP|COMPILE1_IP|COMPILE2_IP|PRIVATE_NET|ADMIN_IPS|ADMIN_USER|SSH_PASSWORD_LOGIN|DNS_SERVERS|NTP_SERVERS|ISOLATED_IPS|BACKUP_HOST_IP|BACKUP_PORT)=' /opt/integris/deploy/inventory.env
```

Ligne 9 : l'état de la machine avant tout changement (nom, adresse, sessions SSH, votre fichier
SSH, swap, pare-feu, noyau, mémoire, disque).

```sh
hostname; ip -4 -o addr show scope global | awk '{print $2, $4}'; ss -Htn state established '( sport = :22 )'; sudo sha256sum /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo cat /etc/ssh/sshd_config.d/05-integris-acces.conf; sudo swapon --show; command -v nft || echo "nft : absent"; uname -r; free -m | sed -n 1,3p; df -h / | tail -1
```

Ligne 10 : **le dry-run de contrôle** et son code de sortie.

```sh
sudo /opt/integris/deploy/common/harden.sh data --dry-run > ~/harden-dry-run-4.txt 2>&1; echo "code de sortie : $?"
```

Ligne 11 : ses tests.

```sh
grep -E 'TEST|ERREUR|ATTENTION' ~/harden-dry-run-4.txt
```

Ligne 12 : l'entrée du pare-feu et les chaînes du rôle.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-4.txt | grep -v '^ *#' | sed -n '/set isolated/,/^  }/p;/chain input/,/^  }/p;/chain role_input/,$p'
```

Ligne 13 : la sortie du pare-feu.

```sh
sed -n '/^--- \/etc\/nftables.conf/,/^}$/p' ~/harden-dry-run-4.txt | grep -v '^ *#' | sed -n '/chain output/,/^  }/p'
```

## 5. POINT D'ARRÊT : envoyez-moi la sortie des lignes 7 à 13

**Ne lancez pas la partie 6 avant mon accord.** Je relis l'inventaire, l'état de la machine, les
tests et les règles. Attendu, en bref (détail dans la partie 9) : `75`, les valeurs de
l'inventaire, `data-latex` et `172.16.0.221/16`, vos sessions depuis 102.180.94.121, le code 0,
six lignes `TEST … : OK`, aucune `ERREUR`.

## 6. Le vrai `harden.sh data` (après mon accord)

Ouvrez le terminal **B** (`ssh prod2`) et laissez-le ouvert, inactif, jusqu'à la fin de la
partie 7.

Ligne 14 (terminal A) : les sessions SSH vues par le serveur, juste avant le lancement.

```sh
ss -Htn state established '( sport = :22 )'
```

Ligne 15 (terminal A) : le lancement. Le journal complet va aussi dans `~/harden-data.log`.

```sh
sudo /opt/integris/deploy/common/harden.sh data 2>&1 | tee ~/harden-data.log
```

Le script s'arrête trois fois pour vous ; tout le reste défile seul.

1. **Le plan**, puis `Tapez « oui » pour continuer :` → `oui`.
2. **Paquets** (quelques minutes), puis **SSH** : `SSH est rechargé…` et
   `La nouvelle session de debian fonctionne ? Tapez « oui » :`.
   - Terminal **C** : `ssh prod2 'echo nouvelle session OK'`, mot de passe. Attendu :
     `nouvelle session OK`. Revenez dans A, tapez `oui` **dans la minute et 50 secondes**.
   - Si C échoue : tapez `non` dans A (la configuration SSH d'avant revient tout de suite ; sans
     réponse, au bout de 2 minutes). Arrêtez-vous et signalez-le.
3. **Réglages du système** (swap de 4 Go), puis **le pare-feu** :
   - les tests `TEST isolement`, `TEST sauvegarde`, `TEST entrée`, `TEST sortie`,
     `TEST services`, tous `OK`, puis `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ;
   - **une ligne `ATTENTION : … HORS de ADMIN_IPS` ou un `ERREUR` : rien n'est appliqué**, le
     script s'arrête de lui-même ;
   - puis `Le pare-feu est appliqué…` et `La nouvelle session SSH fonctionne ? Tapez « oui » :`.
   - Terminal **C** : `ssh prod2 'echo nouvelle session OK'`. Attendu : `nouvelle session OK`.
     Revenez dans A, tapez `oui` **dans la minute et 50 secondes**.
   - Si C échoue : **ne tapez rien**. Au bout de 2 minutes, le pare-feu d'avant revient (aucune
     règle aujourd'hui : tout redevient ouvert) et le script affiche `ERREUR : pas de confirmation …`.
     Arrêtez-vous et signalez-le.
4. **Docker** : installation à travers le pare-feu de sortie (quelques minutes), puis `Terminé`,
   la liste des ports et `ports d'écoute hors boucle locale : conformes au rôle data`.

Si un terminal se ferme pendant le script : attendez 2 minutes, puis rouvrez `ssh prod2`. Si plus
rien ne passe après 3 minutes : console Proxmox, README 8.12.

## 7. Vérifications après le durcissement (terminal A)

Ligne 16 : **juste après la ligne 15**, le code de sortie et les lignes à relire.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|conformes|Terminé' ~/harden-data.log
```

Ligne 17 : le pare-feu en place, les politiques et les minuteurs (aucun retour arrière armé).

```sh
sudo nft list ruleset | grep -c 'policy drop'; sudo nft list set inet integris isolated | grep elements; sudo nft list chain inet integris role_input | grep accept; sudo nft list chain inet integris role_output | grep accept; systemctl is-enabled nftables; systemctl list-timers --all 'integris-*' --no-pager
```

Ligne 18 : SSH et fail2ban.

```sh
ls /etc/ssh/sshd_config.d/; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin|passwordauthentication|maxauthtries|logingracetime) '; sudo fail2ban-client status sshd | tail -3
```

Ligne 19 : swap, noyau, résolution, heure, noms internes.

```sh
sudo swapon --show; sysctl vm.swappiness; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; grep latex.internal /etc/hosts
```

Ligne 20 : Docker sans réseau à lui, et les ports d'écoute.

```sh
sudo cat /etc/docker/daemon.json; systemctl is-active docker; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'
```

Ligne 21 : le noyau installé, en attente du redémarrage.

```sh
uname -r; ls /boot/vmlinuz-*; cat /var/run/reboot-required 2>/dev/null || echo "pas de redémarrage demandé"
```

Ligne 22, **depuis votre PC** (terminal C) : root est refusé (tapez n'importe quoi au mot de
passe).

```sh
ssh root@102.204.24.221
```

## 8. Redémarrage final et contrôle

Ligne 23 (terminal A) : le redémarrage. Les terminaux A et B se ferment.

```sh
sudo systemctl reboot
```

Attendez 1 à 2 minutes, puis, depuis votre PC, ouvrez une session (mot de passe) :

```sh
ssh prod2
```

Ligne 24 : tout est-il revenu seul ?

```sh
uname -r; systemctl is-active nftables fail2ban chrony docker ssh; sudo nft list ruleset | grep -c 'policy drop'; sudo nft list set inet integris isolated | grep elements; sudo swapon --show; sysctl vm.swappiness; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin) '
```

Ligne 25 : noms internes, résolution, heure, ports d'écoute, minuteurs.

```sh
grep latex.internal /etc/hosts; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'; systemctl list-timers --all 'integris-*' --no-pager
```

## 9. Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Arrêtez-vous si…                                                                                    |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 6     | `integris-kit-00c5879.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `FAILED`                                                                                            |
| 7     | aucun message, puis `75`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `File exists` (un kit est déjà là : signalez-le) ; autre nombre                                     |
| 8     | `DATA_HOSTNAME=data-latex`, `APP_IP=172.16.0.220`, `DATA_IP=172.16.0.221`, `COMPILE1_IP=172.16.0.222`, `COMPILE2_IP=172.16.0.223`, `PRIVATE_NET=172.16.0.0/16`, `ADMIN_IPS=102.180.94.121`, `ADMIN_USER=debian`, `SSH_PASSWORD_LOGIN=yes`, `DNS_SERVERS="172.16.0.28 8.8.8.8"`, `NTP_SERVERS="0.debian.pool.ntp.org 1.debian.pool.ntp.org"`, `ISOLATED_IPS=172.16.0.224`, `BACKUP_HOST_IP=172.16.0.224`, `BACKUP_PORT=8443`                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | une valeur différente ou absente                                                                    |
| 9     | `data-latex` ; une interface avec `172.16.0.221/16` ; une ou deux lignes `… 172.16.0.221:22 102.180.94.121:<port>` ; l'empreinte et le contenu de votre `05-integris-acces.conf` (`AllowUsers debian@102.180.94.121`, `PermitRootLogin no`, `MaxAuthTries 3`, `LoginGraceTime 20`) ; aucune ligne de swap ; `nft : absent` ; le noyau actuel ; environ 3 800 Mo de mémoire ; environ 323 Go de disque                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | un autre nom ou une autre adresse ; une session SSH venant d'une autre adresse ; un `05` différent  |
| 10    | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | autre code                                                                                          |
| 11    | six lignes : `TEST isolement : rien de nouveau n'entre depuis 172.16.0.224 (latex-dev), avant toute autre règle, sans exception : OK` ; `TEST sauvegarde : sortie vers 172.16.0.224:8443 autorisée, tout le reste refusé (policy drop) : OK` ; `TEST entrée : SSH depuis 102.180.94.121 ; 5432, 6379, 9000 depuis 172.16.0.220 (app) ; 6379, 9000 depuis 172.16.0.222 et 172.16.0.223 (workers) ; rien d'autre : OK` ; `TEST sortie : policy drop ; seuls sortent : les réponses, la boucle locale, ICMP, DNS vers 172.16.0.28, 8.8.8.8 (53), NTP par chrony et root (123), HTTPS par root et _apt (443, paquets et images), la sauvegarde 172.16.0.224:8443 : OK` ; `TEST services : postgres host, redis host, minio host ; aucun port publié ; PostgreSQL, Redis et MinIO sur DATA_IP seulement : OK` ; `TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application` | une `ERREUR`, une `ATTENTION`, un `TEST` absent                                                     |
| 12    | `set isolated` `{ 172.16.0.224 }` ; `chain input` en `policy drop`, les deux lignes `@isolated` juste après `ct state invalid drop`, puis ICMP, `tcp dport 22 ip saddr @admin ct state new accept`, `jump role_input` ; `role_input` : `ip saddr 172.16.0.220 tcp dport { 5432, 6379, 9000 } accept` et `ip saddr { 172.16.0.222, 172.16.0.223 } tcp dport { 6379, 9000 } accept` ; `role_isolated` vide ; `role_output` : `ip daddr 172.16.0.224 tcp dport 8443 accept`                                                                                                                                                                                                                                                                                                                                                                                                                                  | toute autre règle `accept`                                                                          |
| 13    | `chain output` en `policy drop` : `oif lo accept`, `ct state established,related accept`, ICMP, `ip daddr @resolvers … th dport 53 accept`, `meta skuid { 0, _chrony } udp dport 123 accept`, `meta skuid { 0, _apt } tcp dport 443 accept`, `jump role_output`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `policy accept` ; une autre sortie                                                                  |
| 14    | deux lignes `… 172.16.0.221:22 102.180.94.121:<port>` (A et B)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | une autre adresse source : ne lancez pas la ligne 15                                                |
| 15    | les quatre temps de la partie 6, `oui` trois fois, `nouvelle session OK` deux fois dans C, `Terminé`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une `ERREUR` : notez-la, ne relancez pas                                                            |
| 16    | `code de sortie : 0` ; les cinq `TEST … OK` (isolement, sauvegarde, entrée, sortie, services ; la syntaxe est vérifiée en silence) ; `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ; `Terminé` ; `ports d'écoute hors boucle locale : conformes au rôle data`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | une `ATTENTION` ou une `ERREUR`                                                                     |
| 17    | `3` (entrée, transit, sortie) ; `elements = { 172.16.0.224 }` ; les deux règles de `role_input` de la ligne 12 ; la règle 8443 de `role_output` ; `enabled` ; pas de minuteur `integris-ssh-rollback` ni `integris-nft-rollback`, mais `integris-docker-cleanup.timer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | un minuteur de retour arrière encore listé : signalez-le avant tout                                 |
| 18    | `05-integris-acces.conf` et `10-integris.conf` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`, `passwordauthentication yes`, `maxauthtries 3`, `logingracetime 20` ; fail2ban répond                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `allowusers` avec une autre adresse ; fail2ban absent                                               |
| 19    | `/swapfile file 4G` ; `vm.swappiness = 10` ; `-LLMNR` et `-mDNS` ; au moins une source `^*` ou `^+` (pool Debian) ; `172.16.0.221 data.latex.internal` et `172.16.0.224 backup.latex.internal`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | aucune source NTP joignable après 5 minutes (la sortie 123 serait bloquée)                          |
| 20    | `"iptables": false`, `"ip6tables": false`, `"ip-forward": false` ; `active` ; seulement `sshd` sur le port 22                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | un autre port ouvert hors boucle locale                                                             |
| 21    | le noyau actuel ; dans `/boot`, un noyau plus récent (6.12.118 ou suivant) ; `linux-image-…` ou `*** System restart required ***`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | rien de plus récent dans `/boot` : redémarrez quand même (le contrôle de la ligne 24 reste valable) |
| 22    | `Permission denied`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | une session root qui s'ouvre                                                                        |
| 24    | le **nouveau** noyau ; `active` cinq fois ; `3` ; `elements = { 172.16.0.224 }` ; `/swapfile file 4G` ; `vm.swappiness = 10` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | un service `inactive` ou `failed` ; moins de 3 `policy drop` ; pas de swap                          |
| 25    | les deux noms `*.latex.internal` toujours là ; `-LLMNR -mDNS` ; une source NTP `^*` ; seulement `sshd` sur le port 22 ; seul `integris-docker-cleanup.timer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | un nom `latex.internal` disparu (cloud-init) : signalez-le ; un autre port                          |

## Ensuite

Transmettez les sorties des lignes 16 à 25. La suite sur data-latex (certificat interne,
secrets, démarrage de PostgreSQL, Redis et MinIO) viendra dans une étape à part.
