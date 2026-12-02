# Étape 3 : durcissement réel d'app-latex (102.204.24.220)

Cette étape applique pour de bon `harden.sh app` : paquets, SSH, swap et réglages du système,
pare-feu nftables, Docker. Elle commence par un dry-run de contrôle, identique à celui de l'étape
2 bis, sur le kit du commit `4ec4ab6`. Ce kit diffère de celui de l'étape 2 bis par :

- les services Docker en réseau hôte, testés dès le dry-run (ligne `TEST services`) ;
- un minuteur de 2 minutes qui remet aussi la configuration SSH d'avant si votre session tombe
  avant la confirmation ;
- un retour arrière du pare-feu qui ne peut plus laisser les nouvelles règles en place.

latex-dev ne se connecte jamais à la production : tout passe par votre PC.

## 0. Avant de commencer

- **Trois terminaux sur votre PC**, tous depuis votre adresse 102.180.94.121 :
  - **A** : la session où tourne `harden.sh` ;
  - **B** : une session de secours, ouverte avant le lancement et laissée **ouverte et
    inactive** jusqu'à la fin ;
  - **C** : pour ouvrir de **nouvelles** sessions quand le script le demande (`ssh prod1`).
- **La console Proxmox** d'app-latex à portée de main, au cas où (README 8.12) : le dernier
  recours, `sudo nft flush ruleset`, rouvre tout.
- Comptez 10 à 15 minutes, dont deux moments où vous avez **moins de 2 minutes** pour
  répondre : après le rechargement de SSH, et après l'application du pare-feu. Préparez le
  terminal C et votre mot de passe avant.
- **Une commande à la fois**, sans coller plusieurs lignes quand un mot de passe peut être
  demandé.

## 1. Depuis votre PC : nouvelle archive et transfert

Ligne 1 : fabrique l'archive du commit `4ec4ab6` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-4ec4ab6.tar.gz 4ec4ab6 deploy docker/texlive && sha256sum /tmp/integris-kit-4ec4ab6.tar.gz'
```

Ligne 2 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-4ec4ab6.tar.gz .
```

Ligne 3 : son empreinte sur votre PC (macOS : `shasum -a 256 …` ; PowerShell : `Get-FileHash …`).

```sh
sha256sum integris-kit-4ec4ab6.tar.gz
```

Ligne 4 : la copie sur app-latex. Mot de passe demandé.

```sh
scp integris-kit-4ec4ab6.tar.gz prod1:
```

Ligne 5 : son empreinte sur app-latex. Mot de passe demandé.

```sh
ssh prod1 'sha256sum integris-kit-4ec4ab6.tar.gz'
```

**Attendu** : la même empreinte aux lignes 1, 3 et 5 (archive de 84 194 octets, 75 fichiers) :

```
783e2851a180a659bdd8f5c0f5c0e616fd6392be2d26bf12dcf0c319336567d8
```

**Arrêtez-vous** si une empreinte diffère : refaites la copie et signalez-le.

## 2. Terminal A : `ssh prod1`, kit et dry-run de contrôle

Ouvrez aussi dès maintenant le terminal **B** (`ssh prod1`), et laissez-le ouvert sans rien y
taper jusqu'à la fin de l'étape.

Ligne 1 : vérifie l'empreinte sur le serveur.

```sh
echo "783e2851a180a659bdd8f5c0f5c0e616fd6392be2d26bf12dcf0c319336567d8  integris-kit-4ec4ab6.tar.gz" | sha256sum -c -
```

Ligne 2 : extrait la nouvelle version par-dessus celle de l'étape 2 bis (`inventory.env` n'est
pas dans l'archive : il reste tel quel).

```sh
sudo tar -xzf integris-kit-4ec4ab6.tar.gz -C /opt/integris --no-same-owner
```

Ligne 3 : remet les droits.

```sh
sudo chown -R root:root /opt/integris && sudo chmod -R go-w /opt/integris && sudo chmod 700 /opt/integris/deploy/secrets
```

Ligne 4 : compte les fichiers (ceux du kit, plus votre `inventory.env`).

```sh
sudo find /opt/integris -type f | wc -l
```

Ligne 5 : vérifie que l'inventaire est toujours celui de l'étape 2 bis (même valeurs que le
modèle du kit ; aucune sortie attendue avant `inventaire identique`).

```sh
sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env.example) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env) && echo "inventaire identique"'
```

Ligne 6 : le dry-run de contrôle et son code de sortie.

```sh
sudo /opt/integris/deploy/common/harden.sh app --dry-run > ~/harden-dry-run-3.txt 2>&1; echo "code de sortie : $?"
```

Ligne 7 : ses tests.

```sh
grep -E 'TEST|ERREUR' ~/harden-dry-run-3.txt
```

Ligne 8 : la session SSH vue par le serveur, juste avant le vrai lancement (les terminaux A et
B doivent y figurer, tous deux depuis 102.180.94.121).

```sh
ss -Htn state established '( sport = :22 )'
```

**Ne continuez que si** : ligne 1 `OK`, ligne 4 `76`, ligne 5 `inventaire identique`, ligne 6
`code de sortie : 0`, ligne 7 les quatre lignes `TEST` (tableau de la partie 5) sans `ERREUR`,
ligne 8 deux lignes `… 172.16.0.220:22 102.180.94.121:<port>` et aucune autre adresse source.

## 3. Terminal A : le vrai `harden.sh app`

Ligne 9 : le lancement. Le journal complet va aussi dans `~/harden-app.log`.

```sh
sudo /opt/integris/deploy/common/harden.sh app 2>&1 | tee ~/harden-app.log
```

Le script s'arrête trois fois pour vous (plan, SSH, pare-feu) ; tout le reste défile seul.

1. **Le plan** (cinq points, les mêmes qu'au dry-run), puis `Tapez « oui » pour continuer :`.
   Tapez `oui` puis Entrée. N'importe quoi d'autre arrête tout sans rien modifier.
2. **Les paquets** : quelques minutes de téléchargement et d'installation (fail2ban, nftables,
   chrony, restic…). Rien à faire.
3. **SSH** : le script recharge SSH, arme le minuteur de 2 minutes, affiche
   `SSH est rechargé. Gardez cette session ouverte et, depuis un AUTRE terminal, ouvrez une
NOUVELLE session`, puis `La nouvelle session de debian fonctionne ? Tapez « oui » :`.
   - Dans le terminal **C** : `ssh prod1 'echo nouvelle session OK'`, mot de passe.
   - Attendu dans C : `nouvelle session OK`. Revenez alors dans A et tapez `oui`, **dans la
     minute et 50 secondes** qui suivent la question.
   - Si C échoue : dans A, tapez `non`. La configuration SSH d'avant est remise tout de suite.
     Sans réponse, elle revient seule au bout de 2 minutes. Arrêtez-vous et signalez-le.
4. **Réglages du système**, puis **le pare-feu** :
   - d'abord trois lignes `TEST … : OK` (isolement, sauvegarde, services), puis
     `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ;
   - **s'il apparaît une ligne `ATTENTION : … HORS de ADMIN_IPS` ou un `ERREUR`, rien n'est
     appliqué** : le script s'arrête de lui-même ;
   - puis `Le pare-feu est appliqué. Ouvrez une NOUVELLE session SSH…` et
     `La nouvelle session SSH fonctionne ? Tapez « oui » :`.
   - Dans le terminal **C** : `ssh prod1 'echo nouvelle session OK'`, mot de passe. Attendu :
     `nouvelle session OK`. Revenez dans A et tapez `oui`, **dans la minute et 50 secondes**.
   - Si C échoue (délai dépassé) : **ne tapez rien**. Au bout de 2 minutes, les règles d'avant
     reviennent seules (aucune règle aujourd'hui : tout redevient ouvert), le script affiche
     `ERREUR : pas de confirmation …`. Arrêtez-vous et signalez-le.
5. **Docker** : installation (quelques minutes), puis
   `==> Terminé. Services qui écoutent sur le réseau (à relire) :`, la liste des ports, et
   `ports d'écoute hors boucle locale : conformes au rôle app`.

Si l'un des terminaux se ferme pendant le script : attendez 2 minutes (les minuteurs remettent
SSH ou le pare-feu d'avant), puis rouvrez `ssh prod1`. Si plus rien ne passe après 3 minutes :
console Proxmox, README 8.12.

## 4. Terminal A : vérifications après le durcissement

Ligne 10 : le code de sortie du script et les lignes à relire dans son journal.

```sh
echo "code de sortie : ${PIPESTATUS[0]}"; grep -aE 'TEST|ATTENTION|ERREUR|conformes|Terminé' ~/harden-app.log
```

(À lancer **juste après** la ligne 9 : `PIPESTATUS` ne vaut que pour la commande précédente.)

Ligne 11 : le pare-feu en place, l'isolement de latex-dev et les minuteurs de secours (aucun
ne doit rester armé).

```sh
sudo nft list set inet integris isolated | grep elements; sudo nft list chain inet integris role_isolated | grep -v '^\s*$'; systemctl is-enabled nftables; systemctl list-timers --all 'integris-*' --no-pager
```

Ligne 12 : SSH et fail2ban.

```sh
ls /etc/ssh/sshd_config.d/; sudo sshd -T | grep -iE '^(allowusers|permitrootlogin|passwordauthentication|maxauthtries|logingracetime) '; sudo fail2ban-client status sshd | tail -3
```

Ligne 13 : swap, noyau, résolution de noms, heure, noms internes.

```sh
sudo swapon --show; sysctl vm.swappiness; resolvectl status | grep -E 'LLMNR|MulticastDNS' | sort -u; chronyc -n sources | tail -n +3; grep latex.internal /etc/hosts
```

Ligne 14 : Docker sans réseau à lui, et les ports d'écoute.

```sh
sudo cat /etc/docker/daemon.json; systemctl is-active docker; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]'
```

Ligne 15, **depuis votre PC** (terminal C) : root est refusé. Mot de passe demandé : tapez
n'importe quoi, la connexion doit être refusée.

```sh
ssh root@102.204.24.220
```

Vous pouvez maintenant fermer le terminal B.

## 5. Sortie attendue, et ce qui doit vous arrêter

| Ligne | Attendu                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Arrêtez-vous si…                                                                 |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1     | `integris-kit-4ec4ab6.tar.gz: OK`                                                                                                                                                                                                                                                                                                                                                                                                                       | `FAILED`                                                                         |
| 4     | `76` (75 fichiers du kit et votre `inventory.env`)                                                                                                                                                                                                                                                                                                                                                                                                      | autre nombre                                                                     |
| 5     | `inventaire identique`, rien d'autre                                                                                                                                                                                                                                                                                                                                                                                                                    | une ligne `<` ou `>`                                                             |
| 6     | `code de sortie : 0`                                                                                                                                                                                                                                                                                                                                                                                                                                    | autre code                                                                       |
| 7     | `TEST isolement : … sauf le 443 (Uptime Kuma) : OK` ; `TEST sauvegarde : sortie vers 172.16.0.224:8443 autorisée avant le refus de 172.16.0.0/16 : OK` ; `TEST services : api host, collab host, web host, nginx host, migrate host, superadmin host, certbot host ; aucun port publié ; web, api et collab sur 127.0.0.1, Nginx seul sur 80/443 : OK` ; `TEST syntaxe : nft absent (installé par harden.sh), nft -c passera juste avant l'application` | une ligne `ERREUR` ou un `TEST` absent                                           |
| 8     | deux lignes `0 0 172.16.0.220:22 102.180.94.121:<port>` (les deux premiers nombres peuvent varier)                                                                                                                                                                                                                                                                                                                                                      | une autre adresse source : ne lancez pas la ligne 9                              |
| 9     | les cinq étapes ci-dessus, `oui` aux trois questions, `nouvelle session OK` deux fois dans C, puis `Terminé`                                                                                                                                                                                                                                                                                                                                            | `ERREUR` à un moment quelconque : notez la ligne, ne relancez pas                |
| 10    | `code de sortie : 0` ; trois `TEST … OK` (isolement, sauvegarde, services ; la syntaxe `nft -c` est vérifiée en silence) ; `session SSH depuis 102.180.94.121 : dans ADMIN_IPS` ; `Terminé` ; `ports d'écoute hors boucle locale : conformes au rôle app`                                                                                                                                                                                               | une ligne `ATTENTION` ou `ERREUR`                                                |
| 11    | `elements = { 172.16.0.224 }` ; `chain role_isolated` avec `tcp dport 443 accept` seulement ; `enabled` ; aucun minuteur `integris-ssh-rollback` ni `integris-nft-rollback`, mais `integris-docker-cleanup.timer` (dimanche 04:00 UTC)                                                                                                                                                                                                                  | un minuteur de retour arrière encore listé : signalez-le avant toute autre chose |
| 12    | `05-integris-acces.conf` et `10-integris.conf` ; `allowusers debian@102.180.94.121`, `permitrootlogin no`, `passwordauthentication yes`, `maxauthtries 3`, `logingracetime 20` ; fail2ban `Currently banned` et `Total banned` (quelques bannissements sont normaux : les robots essayaient avant que le pare-feu ne soit posé)                                                                                                                         | `allowusers` avec une autre adresse ; fail2ban absent                            |
| 13    | `/swapfile file 2G` ; `vm.swappiness = 10` ; `-LLMNR` et `-mDNS` ; une ou plusieurs sources `^*` ou `^+` venant du pool Debian ; `172.16.0.221 data.latex.internal` et `172.16.0.224 backup.latex.internal`                                                                                                                                                                                                                                             | aucune source NTP joignable après 5 minutes                                      |
| 14    | `"iptables": false`, `"ip6tables": false`, `"ip-forward": false` ; `active` ; seulement `sshd` sur le port 22                                                                                                                                                                                                                                                                                                                                           | un autre port ouvert hors boucle locale                                          |
| 15    | `Permission denied` (après trois essais au plus)                                                                                                                                                                                                                                                                                                                                                                                                        | une session root qui s'ouvre                                                     |

## Ensuite

Transmettez les sorties des lignes 10 à 15. La suite sur app-latex attend le serveur Données
(certificat interne, secrets) : l'étape suivante sera le durcissement de data-latex, sur le même
modèle (dry-run, puis réel).
