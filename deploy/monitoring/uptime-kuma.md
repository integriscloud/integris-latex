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

Intervalle 60 s, 3 essais avant alerte, « Notification d'expiration du certificat » cochée sur
les sondes HTTPS (alerte 21, 14 et 7 jours avant).

| Nom                   | Type                   | URL / réglage                                                                         | Attendu                                                         |
| --------------------- | ---------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Site                  | HTTP(s) – mot-clé      | `https://latex.integriscloud.com/fr`, mot-clé `Integris LaTeX`                        | 200                                                             |
| Web (Next.js)         | HTTP(s)                | `https://latex.integriscloud.com/healthz`                                             | 200                                                             |
| API et dépendances    | HTTP(s) – requête JSON | `https://latex.integriscloud.com/api/health/ready`, expression `status` = `ok`        | 200 ; 503 si la base, Redis, MinIO ou tous les workers manquent |
| Sauvegarde de la nuit | HTTP(s)                | `https://latex.integriscloud.com/api/health/backup`, intervalle 1 h                   | 200 ; 503 si aucune sauvegarde réussie depuis 26 h              |
| Domaine des fichiers  | HTTP(s)                | `https://latex-files.integriscloud.com/preview/sonde`, codes acceptés `404`           | 404 (Nginx et le serveur de fichiers répondent)                 |
| Certificat du site    | HTTP(s)                | `https://latex.integriscloud.com/fr`, expiration du certificat cochée, intervalle 1 j | alerte 21, 14 et 7 jours avant la fin                           |

`/api/health/ready` détaille `database`, `redis`, `storage` (booléens) et `workers` (nombre de
serveurs de compilation connectés). Avec un seul worker sur deux, la sonde reste verte :
`docker compose logs worker` sur le serveur concerné, et `status.sh` de chaque serveur.

## Alertes

- **E-mail** : notification « SMTP » avec le serveur d'Integris, vers les administrateurs.
- **SMS** (docs/spec.md, « Surveillance ») : Uptime Kuma ne connaît pas l'API SMS de LigdiCash.
  Choix à faire (voir deploy/README.md, « Informations manquantes ») : un fournisseur SMS pris
  en charge par Uptime Kuma, ou une notification « Webhook » vers un petit relais Integris qui
  appelle sms.ligdicash.io.

Associez les notifications à toutes les sondes et faites un essai (« Tester »).

## Surveillance externe du chemin public (obligatoire en plus)

Uptime Kuma ne voit pas le chemin public. Proposition : **Better Stack Uptime**, offre gratuite
(10 sondes, toutes les 3 minutes, alertes par e-mail, échéance des certificats). Rien à
installer, aucune règle de pare-feu : il passe par Internet comme un utilisateur. Vérifiez les
conditions de l'offre gratuite à l'inscription ; UptimeRobot (offre gratuite, 5 minutes) fait
l'affaire aussi si son usage commercial y est permis.

| Sonde externe     | URL                                                                         | Attendu                    |
| ----------------- | --------------------------------------------------------------------------- | -------------------------- |
| Site (public)     | `https://latex.integriscloud.com/fr`, mot-clé `Integris LaTeX`              | 200                        |
| API (public)      | `https://latex.integriscloud.com/api/health/ready`, mot-clé `"status":"ok"` | 200                        |
| Fichiers (public) | `https://latex-files.integriscloud.com/preview/sonde`                       | 404 accepté                |
| Certificat        | échéance du certificat de `latex.integriscloud.com`                         | alerte 14 et 7 jours avant |

Alertes par e-mail vers les mêmes administrateurs. Les deux surveillances se complètent : rouge
dehors et vert dans Uptime Kuma, c'est le chemin public (DNS, hébergeur) ; rouge des deux
côtés, c'est l'Application.
