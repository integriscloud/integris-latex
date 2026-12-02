# Étape 7 : installation d'app-latex et premier test de bout en bout

app-latex reçoit ses secrets, l'accès aux images, Nginx et Let's Encrypt, la base est migrée, les
données initiales et un premier code d'invitation sont posés, le premier super-administrateur est
créé, puis un test de bout en bout se fait **en réel** : accueil en HTTPS, inscription par code
SMS, création d'un projet, paiement réel d'un petit montant et facture conforme au modèle
d'Integris Cloud.

Même modèle que les étapes précédentes : **contrôles en lecture seule** (parties 1 à 4), **point
d'arrêt** (partie 5), **vrai lancement** (parties 6 à 9), **vérifications** (partie 10). Kit et
images du commit `e35176c` (`e35176cc060ffc4bf4f5c5e01184c39c852c9403`). Tous les appels qui attendent sont bornés (`timeout -k`), comme
à l'étape 6 bis. latex-dev ne se connecte jamais à la production ; tout passe par votre PC
(`ssh prod1` pour app-latex, `ssh prod2` pour data-latex). Une commande à la fois.

**Décisions appliquées** (docs/spec.md, 2 décembre 2026) : paiements LigdiCash réels dès le départ
avec le compte marchand de la plateforme mère ; factures au modèle de la plateforme mère
(émetteur IntegrisCloud, numéro `INV-AAAAMM-XXXXXX`, TVA 0 % affichée) ; pages légales complètes,
« à compléter » et bandeau « Version provisoire » pour ce qui n'est pas encore donné ; SMTP de la
plateforme mère ; SMS par sms.ligdicash.io ; premier super-administrateur : +226 74 69 06 78.

## 0. À préparer avant de commencer

- **Les valeurs de la plateforme mère** (dans son fichier de configuration), que vous taperez sur
  app-latex : `LIGDICASH_API_KEY`, `LIGDICASH_AUTH_TOKEN`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASSWORD`, `SMTP_SECURE`, `SMTP_FROM` (l'adresse seule), `SMTP_FROM_NAME`,
  `SMS_API_KEY`, `SMS_TOKEN`, `SMS_API_URL`.
- **La phrase de passe des bundles** (étape 6).
- **Un jeton GitHub dédié aux serveurs, en lecture seule.** Sur GitHub : _Settings → Developer
  settings → Personal access tokens → Tokens (classic) → Generate new token (classic)_. Nom
  « integris-latex serveurs (lecture des images) », une date d'expiration, **une seule case :
  `read:packages`**. Copiez-le dans votre gestionnaire de mots de passe : il ne s'affiche qu'une
  fois. Il permet de lire les images privées, rien d'autre ; le révoquer coupe l'accès.
- **Un téléphone** au +226 74 69 06 78 (code SMS de l'inscription) et **un compte Mobile Money**
  (Orange Money ou Moov Money) pour le paiement réel de 2 000 FCFA (plan Standard, un mois).
- **Rappel** : les sauvegardes des 4 serveurs vers latex-dev (README 3.5 et 5.5) doivent être en
  place **avant d'inviter le premier testeur**. Cette étape ne les pose pas.

## 1. Les images du commit (GitHub et votre PC)

Ligne 1 : la CI de `main` doit être verte. Depuis votre PC :

```sh
ssh latex-dev 'timeout -k 5 60 gh run list --workflow ci.yml --branch main --limit 1'
```

Ligne 2 : lancez le workflow **Images** sur ce commit, depuis GitHub : _Actions → Images → Run
workflow_, branche `main`, champ **commit** :

```
e35176cc060ffc4bf4f5c5e01184c39c852c9403
```

Attendu, en 4 à 6 minutes : l'exécution verte, et dans son résumé les trois images
`ghcr.io/integriscloud/integris-latex-app:e35176cc060ffc4bf4f5c5e01184c39c852c9403`, `…-worker:…` et `…-tools:…`.

## 2. Depuis votre PC : le kit, vers app-latex et data-latex

Ligne 3 : fabrique l'archive du commit `e35176c` sur latex-dev et affiche son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-e35176c.tar.gz e35176c deploy docker/texlive && sha256sum /tmp/integris-kit-e35176c.tar.gz'
```

Ligne 4 : la copie sur votre PC.

```sh
scp latex-dev:/tmp/integris-kit-e35176c.tar.gz .
```

Ligne 5 : son empreinte sur votre PC.

```sh
sha256sum integris-kit-e35176c.tar.gz
```

Ligne 6 : la copie sur app-latex, puis sur data-latex (mot de passe demandé deux fois).

```sh
scp integris-kit-e35176c.tar.gz prod1:
```

```sh
scp integris-kit-e35176c.tar.gz prod2:
```

**Attendu** : la même empreinte aux lignes 3 et 5 (archive de 135 025 octets, 85 fichiers) :

```
86cf4745c365b015e3e93bc76d5fe0f664dde1dbc9e651a0960595c6b845722a
```

## 3. data-latex (`ssh prod2`) : kit, inventaire, accès aux images

Ligne 7 : l'empreinte, puis l'extraction sûre (elle ne touche jamais à `secrets`).

```sh
echo "86cf4745c365b015e3e93bc76d5fe0f664dde1dbc9e651a0960595c6b845722a  integris-kit-e35176c.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-e35176c.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 8 : l'inventaire du kit (deux valeurs remplies : `LETSENCRYPT_EMAIL` et `IMAGE_REPO`), en
gardant l'ancien dans `/root/inventory.env.etape6`.

```sh
sudo cp /opt/integris/deploy/inventory.env /root/inventory.env.etape6 && sudo cp /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /root/inventory.env.etape6) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env)'
```

Ligne 9 : l'accès en lecture aux images (compte GitHub visible, jeton invisible, deux fois).

```sh
sudo /opt/integris/deploy/ops/registry-login.sh
```

Ligne 10 : les trois images du commit sont-elles là ?

```sh
sudo /opt/integris/deploy/ops/registry-login.sh --check e35176cc060ffc4bf4f5c5e01184c39c852c9403
```

## 4. app-latex (`ssh prod1`) : kit, inventaire, accès aux images, ports

Ligne 11 : l'empreinte, puis l'extraction sûre.

```sh
echo "86cf4745c365b015e3e93bc76d5fe0f664dde1dbc9e651a0960595c6b845722a  integris-kit-e35176c.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-e35176c.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne 12 : l'inventaire du kit.

```sh
sudo cp /opt/integris/deploy/inventory.env /root/inventory.env.etape6 && sudo cp /opt/integris/deploy/inventory.env.example /opt/integris/deploy/inventory.env && sudo bash -c 'diff <(grep -E "^[A-Z0-9_]+=" /root/inventory.env.etape6) <(grep -E "^[A-Z0-9_]+=" /opt/integris/deploy/inventory.env)'
```

Ligne 13 : l'accès en lecture aux images, puis leur présence.

```sh
sudo /opt/integris/deploy/ops/registry-login.sh
```

```sh
sudo /opt/integris/deploy/ops/registry-login.sh --check e35176cc060ffc4bf4f5c5e01184c39c852c9403
```

Ligne 14 : le bundle est là, rien n'écoute encore sur 80 et 443, les noms pointent vers
l'adresse publique.

```sh
ls -l /home/debian/app.bundle.gpg; sha256sum /home/debian/app.bundle.gpg; sudo ss -Htln '( sport = :80 or sport = :443 )' | wc -l; getent ahostsv4 latex.integriscloud.com latex-files.integriscloud.com | awk '{print $1}' | sort -u
```

Ligne 15 : **les ports 80 et 443 de 102.204.24.220 arrivent-ils jusqu'à app-latex ?** Le script
répond un mot tiré au hasard pendant 2 minutes au plus.

```sh
sudo /opt/integris/deploy/app/port-check.sh
```

Pendant ce temps, **depuis votre PC** (deux lignes), le même mot doit s'afficher :

```sh
curl --max-time 10 http://102.204.24.220/
```

```sh
curl --max-time 10 http://102.204.24.220:443/
```

Puis revenez dans app-latex et tapez Entrée (sinon, arrêt seul au bout de 2 minutes).

## 5. POINT D'ARRÊT : envoyez-moi la sortie des lignes 1, 2 (le résumé), 7 à 15

**Ne lancez pas la partie 6 avant mon accord.** Attendu en bref (détail en partie 11) : CI verte ;
trois images ; `85` fichiers et l'inventaire qui ne change que `LETSENCRYPT_EMAIL` et
`IMAGE_REPO`, sur les deux serveurs ; `Connecté à ghcr.io` et les trois images `présente` sur les
deux ; le bundle `91f5450f…cc70` ; `0` port ouvert ; `102.204.24.220` ; le mot du test reçu sur 80
et 443 depuis votre PC.

## 6. app-latex : secrets (après mon accord)

Ligne 16 : **la phrase de passe du bundle** (invisible), puis l'effacement du bundle, puis **les
secrets externes**, un par un. Pour chacun, le nom sur la plateforme mère est affiché ; les
secrets (clés, jetons, mots de passe, compte SMTP) sont invisibles et demandés deux fois ; les
autres (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM`, `SMTP_FROM_NAME`, `SMS_API_URL`)
sont visibles. Après chaque saisie, seule la longueur s'affiche. Un récapitulatif (noms et
longueurs) précède `Tapez « oui »` : relisez les longueurs, puis `oui`.

```sh
sudo /opt/integris/deploy/scripts/gen-secrets.sh app --bundle /home/debian/app.bundle.gpg
```

En cas d'erreur sur une valeur après coup : `sudo /opt/integris/deploy/scripts/gen-secrets.sh app
--replace <NOM>` (notre nom ou celui de la plateforme mère) ; s'il en manque une :
`… gen-secrets.sh app --external`.

Ligne 17 : plus rien à remplir, droits du fichier, bundle effacé (aucune valeur affichée).

```sh
sudo grep -cE '^[A-Z0-9_]+=.*__FILL_ME__' /opt/integris/deploy/secrets/api.env; sudo stat -c '%a %U' /opt/integris/deploy/secrets/api.env; ls /home/debian/app.bundle.gpg 2>&1 | tail -1; sudo grep -oE '^(BILLING_COMPANY_NAME|BILLING_ADDRESS|BILLING_SUPPORT_EMAIL|PAYMENT_PROVIDER|SMS_PROVIDER|MAIL_PROVIDER|BETA_MODE)=.*' /opt/integris/deploy/secrets/api.env
```

### 6 bis. Reprise de la saisie (kit `ee26c5d`)

**Si la ligne 16 a refusé une valeur** (« apostrophe ou retour à la ligne non pris en charge ») :
le kit `ee26c5d` accepte tous les caractères imprimables (apostrophe, guillemets, `$`, accent grave,
barre oblique inverse, `#`, espaces) ; seuls le retour à la ligne et les caractères de contrôle
restent refusés. Le bundle est déjà déchiffré et effacé : la reprise ne demande que les secrets
externes qui manquent. Les images restent celles de `e35176c` (aucun code de l'application n'a
changé).

Ligne R1 (PC) : l'archive du kit `ee26c5d` sur latex-dev et son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-ee26c5d.tar.gz ee26c5d deploy docker/texlive && sha256sum /tmp/integris-kit-ee26c5d.tar.gz'
```

Ligne R2 (PC) : la copie sur votre PC, puis son empreinte.

```sh
scp latex-dev:/tmp/integris-kit-ee26c5d.tar.gz .
```

```sh
sha256sum integris-kit-ee26c5d.tar.gz
```

Ligne R3 (PC) : la copie sur app-latex (mot de passe demandé), puis son empreinte là-bas.

```sh
scp integris-kit-ee26c5d.tar.gz prod1:
```

```sh
ssh prod1 'sha256sum integris-kit-ee26c5d.tar.gz'
```

**Attendu** : la même empreinte aux lignes R1, R2 et R3 (archive de 144 271 octets, 87 fichiers) :

```
cc215efed5c2c972543ef5eb842bb1905f9dca779d1dbd89f1c86a115c42dc97
```

Ligne R4 (`ssh prod1`) : l'empreinte, puis l'extraction sûre (elle ne touche jamais à `secrets`).

```sh
echo "cc215efed5c2c972543ef5eb842bb1905f9dca779d1dbd89f1c86a115c42dc97  integris-kit-ee26c5d.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-ee26c5d.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne R5 : **la reprise de la saisie** : seules les valeurs qui manquent sont demandées, puis le
récapitulatif et `oui`.

```sh
sudo /opt/integris/deploy/scripts/gen-secrets.sh app --external
```

Ligne R6 : plus aucune valeur à remplir (les commentaires du fichier, qui citent `__FILL_ME__`, ne
comptent pas), droits du fichier.

```sh
sudo grep -cE '^[A-Z0-9_]+=.*__FILL_ME__' /opt/integris/deploy/secrets/api.env; sudo stat -c '%a %U' /opt/integris/deploy/secrets/api.env
```

| Ligne   | Attendu                                                                                                                                                                                                                        | Arrêtez-vous si…                                                          |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| R1 à R3 | la même empreinte `cc215efed5c2c972…`                                                                                                                                                                                          | une autre empreinte                                                       |
| R4      | `integris-kit-ee26c5d.tar.gz: OK`, puis `87`                                                                                                                                                                                   | `FAILED` ; autre nombre                                                   |
| R5      | une question par valeur manquante (les 12 si rien n'avait été écrit), chacune suivie de sa longueur ; le récapitulatif ; `… valeur(s) écrite(s)` ; s'il ne manquait rien : `toutes les valeurs externes sont déjà renseignées` | une valeur refusée qui ne contient pas de retour à la ligne : signalez-le |
| R6      | `0`, puis `600 root`                                                                                                                                                                                                           | un nombre autre que `0` : relancez R5                                     |

Puis reprenez à la partie 7 (ligne 18).

## 7. app-latex : Nginx, Let's Encrypt, migrations et démarrage

Ligne 18 : les certificats des deux domaines (défi HTTP sur le port 80), puis la configuration
HTTPS complète et le renouvellement automatique.

```sh
sudo /opt/integris/deploy/app/init-certs.sh
```

Ligne 19 : les images, **les migrations avec `integris_owner`**, puis api, web, collab et Nginx.

```sh
sudo /opt/integris/deploy/ops/update.sh e35176cc060ffc4bf4f5c5e01184c39c852c9403
```

## 8. data-latex : données initiales et premier code d'invitation

Ligne 20 (`ssh prod2`) : les plans et les modèles publics (image `tools` du commit).

```sh
sudo /opt/integris/deploy/data/seed.sh e35176cc060ffc4bf4f5c5e01184c39c852c9403
```

Ligne 21 : le premier code d'invitation, 5 utilisations (la bêta est fermée).

```sh
sudo /opt/integris/deploy/data/first-invite.sh EQUIPE-INTEGRIS 5
```

## 9. Premier super-administrateur

1. Dans un navigateur : `https://latex.integriscloud.com/fr/signup`, avec le **+226 74 69 06 78**,
   le code d'invitation `EQUIPE-INTEGRIS`, puis le code reçu **par SMS** (premier vrai SMS).
2. Ligne 22, sur app-latex (`ssh prod1`) :

```sh
sudo timeout -k 5 120 /opt/integris/deploy/ops/dc run --rm superadmin grant "+22674690678" --reason "Premier super-administrateur (étape 7)"
```

3. Rechargez la page : l'entrée **Back-office** apparaît. Les super-administrateurs suivants se
   créent depuis l'interface.

## 9 bis. app-latex : serveur SMTP 172.16.0.16 (kit `fb2aa0c`)

Le serveur SMTP de la plateforme mère (172.16.0.16, port 587, `SMTP_SECURE=false`) est dans le
réseau privé partagé, que le pare-feu d'app-latex refusait. Le kit `fb2aa0c` l'autorise, pour
app-latex seulement, avant le refus du /16. Cette partie se fait quand vous voulez avant la
partie 10 (premiers e-mails) ; elle ne touche ni aux conteneurs ni aux secrets.
Le kit `fb2aa0c` corrige le kit `dce6655` (« output: unbound variable » au dry-run, ligne
`TEST sortie` absente pour app) : si vous aviez commencé avec `dce6655`, reprenez à S1 (S5 n'ajoute
rien la seconde fois).
`SMTP_SECURE=false` veut dire « pas de TLS implicite » : l'API exige STARTTLS et vérifie le
certificat.

Ligne S1 (PC) : l'archive du kit `fb2aa0c` sur latex-dev et son empreinte.

```sh
ssh latex-dev 'git -C ~/integris-latex archive --format=tar.gz -o /tmp/integris-kit-fb2aa0c.tar.gz fb2aa0c deploy docker/texlive && sha256sum /tmp/integris-kit-fb2aa0c.tar.gz'
```

Ligne S2 (PC) : la copie sur votre PC, puis son empreinte.

```sh
scp latex-dev:/tmp/integris-kit-fb2aa0c.tar.gz .
```

```sh
sha256sum integris-kit-fb2aa0c.tar.gz
```

Ligne S3 (PC) : la copie sur app-latex, puis son empreinte là-bas.

```sh
scp integris-kit-fb2aa0c.tar.gz prod1:
```

```sh
ssh prod1 'sha256sum integris-kit-fb2aa0c.tar.gz'
```

**Attendu** : la même empreinte aux lignes S1 à S3 (archive de 150 485 octets, 90 fichiers) :

```
62e136e834fc13ab24626c055f820cf9a8647b750fbfd883bd4cfd54e68b617b
```

Ligne S4 (`ssh prod1`) : l'empreinte, puis l'extraction sûre (elle ne touche ni à `secrets` ni à
votre `inventory.env`).

```sh
echo "62e136e834fc13ab24626c055f820cf9a8647b750fbfd883bd4cfd54e68b617b  integris-kit-fb2aa0c.tar.gz" | sha256sum -c -
```

```sh
sudo tar -xzf integris-kit-fb2aa0c.tar.gz -C /opt/integris --no-same-owner --exclude=deploy/secrets && sudo rm -rf -- /opt/integris/deploy/ca && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chown root:root {} + && sudo find /opt/integris -path /opt/integris/deploy/secrets -prune -o -exec chmod go-w {} + && sudo install -d -m 0700 -o root -g root /opt/integris/deploy/secrets && sudo find /opt/integris -type f -not -path "/opt/integris/deploy/secrets/*" | wc -l
```

Ligne S5 : les deux valeurs du serveur SMTP dans l'inventaire (ajoutées une seule fois), puis leur
relecture.

```sh
sudo grep -q '^SMTP_RELAY_IP=' /opt/integris/deploy/inventory.env || printf '\nSMTP_RELAY_IP=172.16.0.16\nSMTP_RELAY_PORT=587\n' | sudo tee -a /opt/integris/deploy/inventory.env >/dev/null; sudo grep -E '^SMTP_RELAY_(IP|PORT)=' /opt/integris/deploy/inventory.env
```

Ligne S6 : le pare-feu en dry-run (rien n'est modifié).

```sh
sudo /opt/integris/deploy/common/firewall-reload.sh app --dry-run
```

Ligne S7 : **gardez une seconde session SSH ouverte**, puis le rechargement réel. Après « Le
pare-feu est appliqué », ouvrez une **nouvelle** session SSH depuis votre PC (`ssh prod1`) ; si
elle passe, revenez et tapez `oui` avant 2 minutes. Sans `oui`, les règles précédentes reviennent
seules.

```sh
sudo /opt/integris/deploy/common/firewall-reload.sh app
```

Ligne S8 : la règle en place.

```sh
sudo nft list chain inet integris role_output
```

Ligne S9 : le test de connexion SMTP depuis app-latex (borné à 45 s ; ni connexion au compte, ni
message, ni identifiant lu ou affiché).

```sh
sudo /opt/integris/deploy/app/smtp-check.sh
```

Ligne S10, **seulement si S9 refuse le certificat** contre l'adresse 172.16.0.16 et affiche
« noms du certificat : … » : refaites le test avec ce nom, qui est alors enregistré dans `api.env`
(`SMTP_TLS_SERVERNAME`).

```sh
sudo /opt/integris/deploy/app/smtp-check.sh --servername <le nom affiché> --save
```

| Ligne   | Attendu                                                                                                                                                                                          | Arrêtez-vous si…                                                                                                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| S1 à S3 | la même empreinte `62e136e834fc13ab…`                                                                                                                                                            | une autre empreinte                                                                                                            |
| S4      | `integris-kit-fb2aa0c.tar.gz: OK`, puis `90`                                                                                                                                                     | `FAILED` ; autre nombre                                                                                                        |
| S5      | `SMTP_RELAY_IP=172.16.0.16` et `SMTP_RELAY_PORT=587`, une fois chacun                                                                                                                            | une ligne en double                                                                                                            |
| S6      | `TEST SMTP : sortie vers 172.16.0.16:587 … : OK`, puis `TEST sortie : policy accept vers Internet … le reste refusé : OK` ; toutes les lignes `TEST` à `OK` ; `--dry-run : rien n'a été modifié` | une `ERREUR`, ou tout message de bash (`unbound variable`, `line …:`)                                                          |
| S7      | les mêmes `TEST`, la nouvelle session passe, `oui`, `Pare-feu rechargé et enregistré.`                                                                                                           | la nouvelle session ne passe pas : ne tapez rien, les anciennes règles reviennent dans les 2 minutes                           |
| S8      | dans l'ordre : Données (5432, 6379, 9000), la sauvegarde `172.16.0.224:8443`, `ip daddr 172.16.0.16 tcp dport 587 accept`, puis `ip daddr 172.16.0.0/16 drop`                                    | un autre ordre                                                                                                                 |
| S9      | `TCP : connexion établie`, la bannière `220 …`, `STARTTLS : proposé`, le certificat, `TEST SMTP : STARTTLS et certificat vérifié … : OK`                                                         | `connexion TCP impossible` (pare-feu) ; `ne propose pas STARTTLS` ; certificat refusé sans nom proposé : envoyez-moi la sortie |
| S10     | `TEST SMTP : … OK` et `SMTP_TLS_SERVERNAME=… enregistré`                                                                                                                                         | un refus : envoyez-moi la sortie                                                                                               |

**Images** : si S9 passe directement (certificat qui porte l'adresse), les images de `e35176c`
suffisent. **Si S10 a été nécessaire**, l'API doit connaître `SMTP_TLS_SERVERNAME`, ajouté par
`dce6655` : lancez le workflow Images sur `dce6655c509dad2836722a2e88e97b605281cd64` une fois sa CI verte, puis
`sudo /opt/integris/deploy/ops/update.sh dce6655c509dad2836722a2e88e97b605281cd64` ; je vous le confirmerai.

## 10. Vérifications et test de bout en bout

Ligne 23 (votre PC) : HTTPS, en-têtes, domaine des fichiers, santé publique.

```sh
curl -sSI --max-time 15 https://latex.integriscloud.com/fr | grep -iE '^(HTTP|strict-transport|content-security|x-content-type)'
```

```sh
curl -sSI --max-time 15 https://latex-files.integriscloud.com/ | grep -iE '^(HTTP|set-cookie|x-robots)'
```

```sh
curl -sS --max-time 15 https://latex.integriscloud.com/api/health/ready; echo
```

Ligne 24 (app-latex) : services, ports d'écoute, certificats, minuteur de renouvellement.

```sh
sudo timeout -k 5 30 /opt/integris/deploy/ops/dc ps --format '{{.Service}} {{.Status}}'; sudo ss -tlnp | grep -v -E '127\.0\.0\.(1|53|54)|\[::1\]' | awk '{print $4, $6}' | sed 's/,pid=[0-9]*,fd=[0-9]*//g'; sudo ls /etc/letsencrypt/live/; systemctl list-timers integris-certbot.timer --no-pager | sed -n 2p
```

**Le test de bout en bout**, dans un navigateur (téléphone ou ordinateur) :

1. **Accueil** : `https://latex.integriscloud.com` (cadenas valide, page en français) ; en bas,
   les liens « CGU et CGV », « Confidentialité », « Mentions légales », « Cookies » : le bandeau
   « Version provisoire » et les mentions « à compléter » pour ce qui manque, l'émetteur
   IntegrisCloud et son adresse sur les mentions légales.
2. **Inscription par code SMS** : faite en partie 9 (le compte du super-administrateur).
3. **Un projet** : _Nouveau projet_ → un modèle → le projet s'ouvre dans l'éditeur. La
   compilation viendra avec les serveurs de compilation (étape suivante) : ne la testez pas ici.
4. **Une adresse e-mail** : _Mon compte_ → votre adresse → le lien de confirmation arrive par
   e-mail (premier vrai e-mail, par le SMTP de la plateforme mère) → cliquez-le.
5. **Un paiement réel** : _Abonnement_ → plan **Standard**, **mensuel**, 2 000 FCFA (prix lu dans
   la base) → _Payer_ → page LigdiCash → Mobile Money → validation sur le téléphone → retour sur
   Integris LaTeX : « Paiement vérifié », « Facture n° INV-AAAAMM-000001 envoyée par e-mail ».
6. **La facture** (pièce jointe de l'e-mail), conforme au modèle :
   - en haut à gauche **IntegrisCloud**, Secteur 09, Accart Ville, Bobo-Dioulasso, Burkina Faso,
     contact@integriscloud.com (ni RCCM ni IFU tant qu'ils ne sont pas renseignés) ;
   - en haut à droite **FACTURE**, **N° : INV-AAAAMM-000001** (année et mois du jour), date
     d'émission et date d'échéance (le jour du paiement), statut **Payée** ;
   - **Facturé à** : votre nom et votre e-mail (la ville n'est pas collectée aujourd'hui : elle ne
     s'affiche pas) ;
   - **Méthode de paiement** : Mobile Money (Orange Money, Moov Money), via LigdiCash, l'opérateur
     et la transaction ;
   - le tableau **Description / Qté / Prix unitaire / Montant** : « Abonnement Integris LaTeX
     Standard · mensuel · 1 siège · du … au … », 1, 2 000 FCFA, 2 000 FCFA ;
   - **Sous-total HT** 2 000 FCFA, **TVA (0 %)** 0 FCFA, **Total TTC** 2 000 FCFA ; en bas,
     « Montants en francs CFA (XOF) ».
7. **Back-office** : _Back-office → Paiements_ : le paiement, vérifié, avec sa facture
   `INV-AAAAMM-000001`.

L'adresse de retour LigdiCash (`https://latex.integriscloud.com/api/payments/ligdicash/callback`)
est envoyée par l'API avec chaque paiement ; si le compte marchand de la plateforme mère limite
les adresses de retour autorisées, ajoutez-la dans son tableau de bord LigdiCash avant l'essai.

## 11. Sortie attendue, et ce qui doit vous arrêter

| Ligne       | Attendu                                                                                                                                                                                                                                                                                                                                                          | Arrêtez-vous si…                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1           | `completed success` pour le dernier commit de `main`                                                                                                                                                                                                                                                                                                             | une CI rouge ou en cours : attendez qu'elle soit verte                                                                                             |
| 2           | exécution **Images** verte ; trois images `…:e35176cc060ffc4bf4f5c5e01184c39c852c9403` dans le résumé                                                                                                                                                                                                                                                            | une erreur « not on main » ou « full SHA » : vérifiez le champ commit                                                                              |
| 3, 5        | la même empreinte `86cf4745c365b015…`                                                                                                                                                                                                                                                                                                                            | une autre empreinte                                                                                                                                |
| 7, 11       | `integris-kit-e35176c.tar.gz: OK`, puis `85`                                                                                                                                                                                                                                                                                                                     | `FAILED` ; autre nombre                                                                                                                            |
| 8, 12       | `22,23c22,23`, `< LETSENCRYPT_EMAIL=`, `< IMAGE_REPO=ghcr.io/OWNER/integris-latex`, `---`, `> LETSENCRYPT_EMAIL=contact@integriscloud.com`, `> IMAGE_REPO=ghcr.io/integriscloud/integris-latex`                                                                                                                                                                  | toute autre ligne `<` ou `>`                                                                                                                       |
| 9, 13 (1re) | `jeton : 40 caractères` (ou la longueur de votre jeton), `Connecté à ghcr.io en lecture (jeton dans /root/.docker/config.json, 600).`                                                                                                                                                                                                                            | `connexion refusée par ghcr.io` : jeton, compte ou case `read:packages`                                                                            |
| 10, 13 (2e) | trois lignes `… : présente`, puis `Les trois images du commit … sont sur ghcr.io.`                                                                                                                                                                                                                                                                               | une image `ABSENTE` : le workflow Images n'a pas tourné sur ce commit (ligne 2)                                                                    |
| 14          | le bundle `-rw------- debian`, SHA-256 `91f5450f…cc70` ; `0` ; `102.204.24.220` (une seule ligne)                                                                                                                                                                                                                                                                | un autre SHA-256 ; un port déjà ouvert ; une autre adresse                                                                                         |
| 15          | sur votre PC, deux fois le mot `integris-…` affiché par le script ; sur app-latex, `requête reçue sur 80 …` et `… sur 443 …`, puis `Test des ports terminé`                                                                                                                                                                                                      | un délai dépassé sur le PC : le port n'arrive pas jusqu'à app-latex (hébergeur, traduction d'adresse) ; signalez-le avant Let's Encrypt            |
| 16          | `bundle … SHA-256 91f5450f…cc70`, `autorité interne installée … 04a6b159…6eea`, les fichiers écrits (`api.env`, `collab.env`, `web.env`, `migrate.env`), puis douze saisies, chacune suivie de sa longueur ; le récapitulatif ; `12 valeur(s) écrite(s)`                                                                                                         | `déchiffrement impossible` (phrase de passe fausse : rien n'est écrit, relancez) ; une longueur qui ne correspond pas à votre valeur (`--replace`) |
| 17          | `0` ; `600 root` ; `No such file or directory` (bundle effacé) ; `BILLING_COMPANY_NAME=IntegrisCloud`, `BILLING_ADDRESS=Secteur 09, Accart Ville, Bobo-Dioulasso, Burkina Faso`, `BILLING_SUPPORT_EMAIL=contact@integriscloud.com`, `PAYMENT_PROVIDER=ligdicash`, `SMS_PROVIDER=ligdicash`, `MAIL_PROVIDER=smtp`, `BETA_MODE=closed`                             | un nombre autre que `0` (`--external`)                                                                                                             |
| 18          | `Nginx en HTTP seul`, deux fois `Successfully received certificate`, `Configuration complète (HTTPS)`, le minuteur `integris-certbot.timer`                                                                                                                                                                                                                      | `résout vers … pas 102.204.24.220` ; un échec du défi (port 80, ligne 15)                                                                          |
| 19          | `Migrations de la base (integris_owner)`, `All migrations have been successfully applied`, `api`, `web`, `collab`, `nginx` `healthy`, puis la vérification publique : `{"status":…,"database":true,"redis":true,"storage":true,"workers":0}` et `ATTENTION : vérification publique : HTTP 503 (sans worker, c'est attendu …)`, puis `Version … en place sur app` | une `ERREUR` ; `database`, `redis` ou `storage` à `false`                                                                                          |
| 20          | `Plans: 4 ensured.`, `Templates: … uploaded`, `Données initiales en place`                                                                                                                                                                                                                                                                                       | une erreur de connexion (accès aux images, ligne 10)                                                                                               |
| 21          | `Code d'invitation EQUIPE-INTEGRIS créé (5 utilisations).`                                                                                                                                                                                                                                                                                                       | une erreur `BetaInvitation` (migrations, ligne 19)                                                                                                 |
| 22          | le rôle accordé (ligne de `superadmin.mjs`)                                                                                                                                                                                                                                                                                                                      | une erreur de compte introuvable : l'inscription de la partie 9 n'est pas faite (le numéro doit être exactement +22674690678)                      |
| 23          | `HTTP/2 200`, `strict-transport-security`, `content-security-policy`, `x-content-type-options: nosniff` ; pour les fichiers `HTTP/2 404`, `x-robots-tag`, aucun `set-cookie` ; la santé `"database":true,"redis":true,"storage":true,"workers":0`                                                                                                                | un certificat refusé ; un `set-cookie` sur le domaine des fichiers                                                                                 |
| 24          | `api`, `web`, `collab`, `nginx` « Up … (healthy) » ; seuls `sshd` (22) et `nginx` (80, 443) hors boucle locale ; `latex.integriscloud.com` et `latex-files.integriscloud.com` dans `live` ; le minuteur de renouvellement                                                                                                                                        | un autre port ouvert                                                                                                                               |
| test        | les 7 points ci-dessus                                                                                                                                                                                                                                                                                                                                           | un SMS ou un e-mail qui n'arrive pas (valeurs de la plateforme mère : `--replace`) ; une facture non conforme : envoyez-la-moi                     |

## Ensuite

Transmettez les sorties des lignes 16 à 24 (aucune ne contient de secret) et le PDF de la facture
d'essai. L'étape suivante installera les serveurs de compilation (bundle `compile.bundle.gpg`,
image TeX Live, gVisor), puis les sauvegardes, à terminer **avant d'inviter le premier testeur**.
