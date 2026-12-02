# Étape 1 : le kit sur app-latex (102.204.24.220)

> **Mise à jour du 2 décembre 2026** : les commandes d'extraction du kit ne touchent plus jamais à
> `/opt/integris/deploy/secrets` (ni `tar`, ni `chown`, ni `chmod`), et le comptage des fichiers
> l'exclut (README 2.1). Les nombres attendus ci-dessous en tiennent compte.

Cette étape amène le kit sur app-latex et lit l'état du serveur. Elle ne modifie rien d'autre
que `/opt/integris` : **pas de pare-feu, pas de changement SSH, pas de paquet**, et `harden.sh`
n'est pas lancé. latex-dev ne se connecte jamais à la production : tout passe par votre PC, où
`ssh latex-dev` et `ssh prod1` (app-latex, par mot de passe) sont configurés dans `~/.ssh/config`.

Le kit est celui du commit `c67b313` : les dossiers `deploy/` et `docker/texlive/`.

## 1. Depuis votre PC : transfert et intégrité

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-c67b313.tar.gz c67b313 deploy docker/texlive && sha256sum /tmp/integris-kit-c67b313.tar.gz'
scp latex-dev:/tmp/integris-kit-c67b313.tar.gz .
sha256sum integris-kit-c67b313.tar.gz
scp integris-kit-c67b313.tar.gz prod1:
ssh prod1 'sha256sum integris-kit-c67b313.tar.gz'
```

Ce que font ces commandes, dans l'ordre :

1. fabrique l'archive sur latex-dev et affiche son empreinte SHA-256 ;
2. la copie sur votre PC ;
3. calcule l'empreinte sur votre PC (sur macOS : `shasum -a 256 integris-kit-c67b313.tar.gz` ;
   sous Windows PowerShell : `Get-FileHash integris-kit-c67b313.tar.gz`) ;
4. la copie dans le dossier personnel de `debian` sur app-latex (mot de passe demandé) ;
5. calcule l'empreinte sur app-latex (mot de passe demandé de nouveau).

**Attendu :** les trois empreintes sont identiques. L'archive fait 66 077 octets.

```
93af07a73ee6ef030d8dde3eb899333818e2eb75a5009de888db3cca40412ed6
```

**Arrêtez-vous** si une empreinte diffère : n'allez pas plus loin, refaites la copie et signalez-le.

## 2. Sur app-latex (`ssh prod1`), bloc par bloc

### Bloc A : vérifier et installer le kit

C'est le seul bloc qui modifie quelque chose, et seulement `/opt/integris`.

```sh
echo "93af07a73ee6ef030d8dde3eb899333818e2eb75a5009de888db3cca40412ed6  integris-kit-c67b313.tar.gz" | sha256sum -c -
sudo mkdir /opt/integris
sudo tar -xzf integris-kit-c67b313.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets
sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets
sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

1. Vérifie l'empreinte une dernière fois, sur le serveur.
2. Crée `/opt/integris`. La commande échoue si le dossier existe déjà, ce qui évite d'écraser
   quoi que ce soit.
3. Extrait le kit, avec des fichiers appartenant à root.
4. Rend le kit non modifiable par les autres comptes, et ferme le dossier des secrets (700).
5. Compte les fichiers extraits.

### Bloc B : lire l'état du serveur

Ce bloc ne fait que lire ; il sert à valider l'inventaire et à le compléter.

```sh
grep -E '^(PRETTY_NAME|VERSION_ID)=' /etc/os-release
hostname; ip -4 -o addr show scope global; ip route show default
ss -Htn state established '( sport = :22 )'
resolvectl dns; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u
timedatectl show -p Timezone -p NTPSynchronized; timedatectl show-timesync -p ServerName -p ServerAddress 2>/dev/null; chronyc -n sources 2>/dev/null
nproc; free -m; swapon --show; df -h /
sudo ss -tulpn | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'
sudo nft list ruleset | head -20; sudo iptables -S 2>/dev/null | head -5
systemctl is-active docker fail2ban 2>&1; command -v python3 restic docker
```

Ce que lit chaque ligne :

1. Version de Debian.
2. Nom de la machine, adresse privée et passerelle.
3. **Adresse d'où vient votre session SSH**, le point clé avant tout pare-feu.
4. Résolveurs DNS et état de LLMNR et MulticastDNS.
5. Fuseau horaire et source de l'heure. Les serveurs NTP utilisés serviront à remplir
   `NTP_SERVERS`.
6. Processeurs, mémoire, swap, disque.
7. Ports ouverts vers l'extérieur.
8. Pare-feu existant, éventuellement posé par l'hébergeur.
9. Ce qui est déjà installé.

## 3. Sortie attendue, et ce qui doit vous arrêter

| Ligne                | Attendu                                                                                                     | Arrêtez-vous si…                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `sha256sum -c`       | `integris-kit-c67b313.tar.gz: OK`                                                                           | `FAILED`                                                                                          |
| `mkdir`              | aucun message                                                                                               | `File exists` : le kit est déjà là, ne pas écraser, à signaler                                    |
| nombre de fichiers   | `69`                                                                                                        | autre nombre                                                                                      |
| OS                   | `VERSION_ID="13"`                                                                                           | autre version                                                                                     |
| adresse              | `inet 172.16.0.220/16`, passerelle `172.16.255.254`                                                         | autre adresse : l'inventaire est faux                                                             |
| session SSH          | une ligne `… 172.16.0.220:22 102.180.94.121:<port>`                                                         | **toute autre adresse source** : la future règle SSH vous couperait, ne lancez jamais `harden.sh` |
| DNS                  | une ou plusieurs adresses (à noter pour `DNS_SERVERS`)                                                      | aucune adresse                                                                                    |
| LLMNR / MulticastDNS | `+LLMNR` attendu à ce stade, puisque `harden.sh` n'est pas encore passé                                     | rien à faire maintenant                                                                           |
| heure                | `Timezone=Etc/UTC` (ou `UTC`), `NTPSynchronized=yes`, un ou plusieurs serveurs (à noter pour `NTP_SERVERS`) | `NTPSynchronized=no`                                                                              |
| matériel             | `4`, environ 7 900 Mo de mémoire, pas de swap, environ 200 Go de disque                                     | très différent de l'inventaire                                                                    |
| ports                | `22` (sshd), et peut-être `5355` (LLMNR)                                                                    | un autre service inconnu qui écoute : à signaler                                                  |
| pare-feu             | vide ou quasi vide                                                                                          | des règles existantes : à connaître avant `harden.sh`                                             |
| services             | `inactive` ou `unknown` pour docker et fail2ban                                                             | rien de bloquant, à signaler                                                                      |

## Ensuite

Transmettez la sortie complète du bloc B. On en tire les valeurs `DNS_SERVERS` et
`NTP_SERVERS` de l'inventaire. L'étape 2 sera : inventaire complété, nouvelle archive, puis
`harden.sh --dry-run` pour tout voir avant d'appliquer quoi que ce soit.
