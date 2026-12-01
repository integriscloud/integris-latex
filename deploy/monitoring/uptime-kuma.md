# Supervision avec Uptime Kuma

Pour la bêta, Uptime Kuma tourne sur **latex-dev** (102.204.24.224), la seule machine hors des
quatre serveurs : il voit donc une panne du serveur Application lui-même. C'est **provisoire**,
comme les sauvegardes (deploy/README.md, 3.5) : latex-dev est aussi le serveur de développement.
Uptime Kuma ne joint que les adresses publiques : les serveurs Données et Compilation
n'acceptent aucune connexion de sa part, leur état est rapporté par l'API.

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

Avant de créer les sondes, vérifiez que latex-dev joint bien le site par son adresse publique
(les deux machines sont derrière la même traduction d'adresses) :

```sh
curl -sI https://latex.integriscloud.com/healthz | head -1
```

Attendu : `HTTP/2 200`.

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
