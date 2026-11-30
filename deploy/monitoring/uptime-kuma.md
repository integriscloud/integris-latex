# Supervision avec Uptime Kuma

Uptime Kuma tourne **hors des quatre serveurs** (une machine Integris existante ou un petit
serveur), pour voir une panne du serveur Application lui-même. Il ne joint que les adresses
publiques : les serveurs Données et Compilation n'acceptent aucune connexion de sa part, leur
état est rapporté par l'API.

## Installation (sur la machine de supervision)

```sh
sudo mkdir -p /opt/integris-monitoring
sudo cp deploy/monitoring/compose.yml /opt/integris-monitoring/
cd /opt/integris-monitoring && sudo docker compose up -d
```

Résultat attendu : `docker compose ps` montre `uptime-kuma` « Up (healthy) ». L'interface écoute
sur `127.0.0.1:3001` seulement : depuis votre poste, `ssh -L 3001:127.0.0.1:3001 <machine>`, puis
http://127.0.0.1:3001. Créez le compte administrateur au premier accès (mot de passe fort).

## Sondes à créer

Intervalle 60 s, 3 essais avant alerte, « Notification d'expiration du certificat » cochée sur
les sondes HTTPS (alerte 21, 14 et 7 jours avant).

| Nom                   | Type                   | URL / réglage                                                                  | Attendu                                                         |
| --------------------- | ---------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Site                  | HTTP(s) – mot-clé      | `https://latex.integriscloud.com/fr`, mot-clé `Integris LaTeX`                 | 200                                                             |
| Web (Next.js)         | HTTP(s)                | `https://latex.integriscloud.com/healthz`                                      | 200                                                             |
| API et dépendances    | HTTP(s) – requête JSON | `https://latex.integriscloud.com/api/health/ready`, expression `status` = `ok` | 200 ; 503 si la base, Redis, MinIO ou tous les workers manquent |
| Sauvegarde de la nuit | HTTP(s)                | `https://latex.integriscloud.com/api/health/backup`, intervalle 1 h            | 200 ; 503 si aucune sauvegarde réussie depuis 26 h              |
| Domaine des fichiers  | HTTP(s)                | `https://latex-files.integriscloud.com/preview/sonde`, codes acceptés `404`    | 404 (Nginx et le serveur de fichiers répondent)                 |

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
