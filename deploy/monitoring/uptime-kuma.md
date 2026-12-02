# Supervision avec Uptime Kuma

Pour la bêta, Uptime Kuma tourne sur **latex-dev** (102.204.24.224 → 172.16.0.224), la seule
machine hors des quatre serveurs : il voit donc une panne du serveur Application lui-même. C'est
**provisoire**, comme les sauvegardes (deploy/README.md, 3.5) : latex-dev est aussi le serveur de
développement.

**Ce qu'il joint, et ce qu'il ne voit pas.** latex-dev est dans le même réseau privé que la
production et ne joint pas les adresses publiques (pas de retour NAT). Uptime Kuma sonde donc
l'Application par son adresse **privée**, `172.16.0.220:443`, en gardant les vrais noms dans les
URL : dans son seul conteneur, `latex.integriscloud.com` et `latex-files.integriscloud.com` sont
résolus vers 172.16.0.220 (`extra_hosts` de `compose.yml`). TLS envoie le bon nom (SNI) et
vérifie le vrai certificat Let's Encrypt.

- Le pare-feu de l'Application refuse tout ce qui vient de latex-dev, **sauf le 443**, déjà
  public. Aucune règle n'ouvre autre chose : ni SSH, ni le 80, ni Données, ni Compilation.
  L'état de Données et des workers est rapporté par l'API (`/api/health/ready`).
- Il ne voit **pas** le chemin public : DNS, traduction d'adresse de l'hébergeur, accès depuis
  Internet. Une panne de ce chemin laisse Uptime Kuma au vert : la **surveillance externe** (plus
  bas) la couvre.

## Installation (sur latex-dev)

```sh
sudo mkdir -p /opt/integris-monitoring
sudo cp deploy/monitoring/compose.yml /opt/integris-monitoring/
cd /opt/integris-monitoring && sudo docker compose up -d
```

Résultat attendu : `docker compose ps` montre `uptime-kuma` « Up (healthy) », et
`ss -ltn | grep 3001` une seule ligne, `127.0.0.1:3001` : l'interface n'est **pas** exposée.
On y accède par un tunnel SSH, depuis votre poste :

```sh
ssh -N -L 3001:127.0.0.1:3001 debian@102.204.24.224
```

puis http://127.0.0.1:3001. Au premier accès, **créez vous-même le compte administrateur** (mot
de passe fort, gardé dans votre gestionnaire). Le kit ne crée aucun compte. Pas de publication
derrière Nginx : la configuration Nginx de latex-dev n'est pas touchée par le kit ; si vous la
voulez un jour, mettez-la derrière une authentification (et l'authentification à deux facteurs
d'Uptime Kuma).

Avant de créer les sondes, vérifiez la résolution dans le conteneur, puis le chemin par
l'adresse privée (même nom, même certificat) :

```sh
cd /opt/integris-monitoring && sudo docker compose exec uptime-kuma getent hosts latex.integriscloud.com latex-files.integriscloud.com
curl -sI --resolve latex.integriscloud.com:443:172.16.0.220 https://latex.integriscloud.com/healthz | head -1
```

Attendu : deux lignes `172.16.0.220 …`, puis `HTTP/2 200` (certificat vérifié par `curl` sous
le vrai nom). Si les paramètres d'Uptime Kuma proposent un cache DNS, laissez-le **désactivé** :
il pourrait interroger le DNS public au lieu du fichier `hosts` du conteneur. Une sonde verte
prouve le bon chemin : l'adresse publique, elle, ne répond jamais depuis latex-dev.

## Sondes à créer

Uptime Kuma 2.5 (image épinglée). Intervalle 60 s, 3 essais avant alerte, sauf mention contraire.

| Nom                        | Type                 | Réglage                                                                                                                                  | Attendu                                                                       |
| -------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Site                       | HTTP(s) – Mot-clé    | `https://latex.integriscloud.com/fr`, mot-clé `Integris LaTeX`                                                                           | 200 et le mot-clé                                                             |
| Web (Next.js)              | HTTP(s)              | `https://latex.integriscloud.com/healthz`                                                                                                | 200                                                                           |
| API, base et workers       | HTTP(s) – Json Query | `https://latex.integriscloud.com/api/health/ready` ; expression `status = "ok" and workers >= 1`, condition `==`, valeur attendue `true` | `true` ; 503 ou `false` si la base, Redis, MinIO ou tous les workers manquent |
| Sauvegarde de data-latex   | HTTP(s)              | `https://latex.integriscloud.com/api/health/backup`, intervalle 3600 s                                                                   | 200 ; 503 si aucune sauvegarde réussie depuis 26 h                            |
| Sauvegardes des 4 serveurs | Push                 | intervalle de battement 3900 s ; son URL va dans `install.sh --kuma-push` (latex-dev)                                                    | un battement `up` chaque heure ; `down` avec les dépôts en retard             |
| Domaine des fichiers       | HTTP(s)              | `https://latex-files.integriscloud.com/preview/sonde`, codes acceptés `404`                                                              | 404 (Nginx et le serveur de fichiers répondent)                               |
| Certificats                | HTTP(s)              | `https://latex.integriscloud.com/fr`, « Notification d'expiration du certificat » cochée, intervalle 86400 s                             | alerte 21, 14 et 7 jours avant la fin                                         |

`/api/health/ready` détaille `database`, `redis`, `storage` (booléens) et `workers` (nombre de
serveurs de compilation connectés, 2 en temps normal). Avec un seul worker sur deux, la sonde
reste verte : `docker compose logs worker` sur le serveur concerné, et `status.sh`.

La sonde **Push** reçoit, chaque heure (minute 10), le résultat de
`/opt/integris-backup/freshness.sh` sur latex-dev : chaque dépôt (`integris-data`, `-app`,
`-compile1`, `-compile2`) doit avoir reçu un instantané depuis moins de 26 h. Sans battement
pendant 65 minutes, elle passe aussi en panne. Le détail est dans
`/var/lib/integris-backup/status.json` (`sudo deploy/backup/storage/install.sh --check`).

## Alertes

- **Telegram** (décision du 2 décembre 2026) : un bot créé par l'administrateur ; son jeton est
  saisi par lui dans l'interface d'Uptime Kuma, jamais dans Git, un fichier ou une commande
  (`deploy/ETAPE-9-sauvegardes.md`, ligne 29). **Aucun compte SMTP sur latex-dev**, ni celui de
  l'application ni un autre.
- **E-mail** : envoyé par la surveillance externe (plus bas), depuis ses propres serveurs.
- **SMS** (docs/spec.md, « Surveillance ») : Uptime Kuma ne connaît pas l'API SMS de LigdiCash.
  Choix à faire (voir deploy/README.md, « Informations manquantes ») : un fournisseur SMS pris
  en charge par Uptime Kuma, ou une notification « Webhook » vers un petit relais Integris qui
  appelle sms.ligdicash.io.

Associez les notifications à toutes les sondes et faites un essai (« Tester »).

## Surveillance externe du chemin public (obligatoire en plus)

Uptime Kuma ne voit pas le chemin public (DNS, traduction d'adresse de l'hébergeur, Internet).
Proposition : **UptimeRobot, offre gratuite** (sondes toutes les 5 minutes, alertes par e-mail ;
ses conditions actuelles autorisent l'usage commercial de l'offre gratuite : vérifiez-le à
l'inscription). Rien à installer, aucune règle de pare-feu : il passe par Internet comme un
utilisateur. Pas à pas : `deploy/ETAPE-9-sauvegardes.md`, partie 9.

| Sonde externe         | Type    | URL                                                                         | Attendu |
| --------------------- | ------- | --------------------------------------------------------------------------- | ------- |
| Integris LaTeX – site | Keyword | `https://latex.integriscloud.com/fr`, mot-clé `Integris LaTeX` (« exists ») | présent |
| Integris LaTeX – API  | Keyword | `https://latex.integriscloud.com/api/health/ready`, mot-clé `"status":"ok"` | présent |
| Integris LaTeX – web  | HTTP(s) | `https://latex.integriscloud.com/healthz`                                   | 200     |

Les deux surveillances se complètent : rouge dehors et vert dans Uptime Kuma, c'est le chemin
public (DNS, hébergeur) ; rouge des deux côtés, c'est l'Application.
