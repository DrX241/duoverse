# Déployer DUOVERSE gratuitement

Coût : **0 €**. Aucun nom de domaine n'est nécessaire, les adresses `*.vercel.app` et `*.onrender.com` suffisent.

| Rôle | Service gratuit | Ce qu'il héberge |
|---|---|---|
| Code | GitHub | le dépôt, la CI et le réveil automatique |
| Base de données | Neon (Free) | PostgreSQL |
| Serveur de jeu (API + temps réel) | Render (Free) | `apps/server` via `render.yaml` |
| Site web | Vercel (Hobby) | `apps/web` (Next.js) |

Les limites des offres gratuites, constatées en décembre 2026 (à revérifier sur chaque site, elles changent) :

- **Render Free** : le serveur s'endort après 15 minutes sans trafic, et le réveil prend de quelques secondes à environ une minute. Les 750 h gratuites par mois suffisent pour **un** service allumé en permanence.
- **Neon Free** : environ 0,5 Go de base. La base s’arrête après 5 minutes sans requête et redémarre en moins d’une seconde à la suivante ; le quota mensuel porte sur ses heures de fonctionnement. C’est pour ça que `/api/health` n’interroge pas la base (`/api/health/db` le fait, pour un contrôle manuel). L’historique de restauration est court : fais tes propres sauvegardes.
- **Comportement de DUOVERSE au redémarrage** : quand le serveur s'endort, les parties asynchrones sont conservées, et les parties en direct se mettent en pause puis reprennent à la reconnexion.

Ordre à suivre : Neon → GitHub → Render → Vercel → réveil automatique. Compte environ 45 minutes.

---

## 1. Neon (base de données)

1. Crée un compte sur https://neon.tech, puis un projet. Choisis la région **AWS Europe Central 1 (Frankfurt)**, la même que le serveur Render.
2. Dans **Connect**, copie la chaîne de connexion **directe** (sans `-pooler` dans l’adresse). Elle ressemble à :
   `postgresql://neondb_owner:MOT-DE-PASSE@ep-xxxx.eu-central-1.aws.neon.tech/neondb?sslmode=require`
   C’est ta `DATABASE_URL`.
   > Utilise la connexion directe : les migrations Prisma, lancées à chaque démarrage du serveur, ne passent pas par le pooler.
3. Tu n’as rien d’autre à configurer : les tables sont créées automatiquement au premier démarrage du serveur.

## 2. GitHub

1. Crée un dépôt, de préférence **public** : les minutes d'Actions y sont illimitées, ce qui permet le réveil automatique. Aucun secret n'est stocké dans le code.
2. Envoie le code :
   ```bash
   git add -A && git commit -m "DUOVERSE MVP"
   git remote add origin https://github.com/<toi>/duoverse.git
   git push -u origin main
   ```

## 3. Render (serveur de jeu)

1. Crée un compte sur https://render.com en te connectant avec GitHub.
2. Va dans **New**, puis **Blueprint**, et choisis ton dépôt. Render lit `render.yaml`.
3. Renseigne les deux valeurs demandées :
   - `DATABASE_URL` : la chaîne Neon de l'étape 1 ;
   - `WEB_ORIGIN` : mets provisoirement `https://example.com`, tu la corrigeras à l'étape 5.
4. Lance le déploiement. Le premier build Docker prend quelques minutes.
5. Note l'adresse du service, par exemple `https://duoverse-api.onrender.com`. Vérifie que `https://duoverse-api.onrender.com/api/health` répond `{"ok":true,...}`.

## 4. Vercel (site web)

1. Crée un compte sur https://vercel.com en te connectant avec GitHub.
2. Clique sur **Add New**, puis **Project**, et importe ton dépôt.
3. Dans **Root Directory**, mets `apps/web`. Vercel détecte Next.js et pnpm.
4. Dans **Environment Variables**, ajoute :
   - `API_INTERNAL_URL` = `https://duoverse-api.onrender.com`
   - `NEXT_PUBLIC_SOCKET_URL` = `https://duoverse-api.onrender.com`
5. Lance le déploiement et note l'adresse, par exemple `https://duoverse.vercel.app`.

## 5. Relier les deux

1. Sur Render, ouvre le service `duoverse-api`, puis **Environment**, et mets `WEB_ORIGIN` = l'adresse Vercel exacte, sans `/` final. Enregistre : le service redéploie.
2. Ouvre l'adresse Vercel et crée deux comptes, un sur ton téléphone et un sur ton ordinateur. **C'est le lien à partager.**

## 6. Réveil automatique (recommandé)

Sans ce réveil, le serveur s'endort au bout de 15 minutes et la première visite suivante peut échouer ou attendre environ une minute.

- **Dépôt public** : sur GitHub, va dans **Settings**, puis **Secrets and variables**, **Actions**, onglet **Variables**, et crée `API_URL` = `https://duoverse-api.onrender.com`. Le workflow `keep-alive` appelle le serveur toutes les 14 minutes. Note : GitHub désactive les tâches planifiées d'un dépôt resté sans commit pendant 60 jours.
- **Dépôt privé** : supprime `.github/workflows/keep-alive.yml` et crée à la place une tâche gratuite sur https://cron-job.org qui appelle `https://duoverse-api.onrender.com/api/health` toutes les 14 minutes.

## 7. Pendant la bêta

- **Mot de passe oublié** : il n'y a pas encore d'e-mail. Lance cette commande depuis ton ordinateur :
  ```bash
  DATABASE_URL="<chaîne Neon>" pnpm --filter @duoverse/server admin:reset-password ami@exemple.fr NouveauMotDePasse
  ```
- **Sauvegardes** : l'offre gratuite de Neon ne garde qu'un court historique. Exporte la base de temps en temps avec `pg_dump "<chaîne Neon>" > sauvegarde.sql`, et garde ce fichier en lieu sûr, car il contient des données personnelles.
- **Logs** : ils sont consultables sur Render, dans l'onglet **Logs** du service.
- **Mises à jour** : chaque `git push` sur `main` redéploie Render automatiquement. Vercel aussi, à condition que l’application GitHub de Vercel ait accès au dépôt ; sinon, republie avec `vercel deploy --prod` depuis la racine du dépôt.

## Quand passer au payant (plus tard)

| Signal | Solution | Coût indicatif |
|---|---|---|
| Le réveil gêne, ou plus de 500 Mo de données | Render Starter et/ou Neon Launch | environ 7 $/mois pour Render ; Neon est facturé à l’usage (à vérifier sur neon.tech/pricing) |
| Besoin d'un vrai lien | Nom de domaine | environ 10 €/an |
| Plusieurs centaines de joueurs simultanés | voir ARCHITECTURE.md §8 (Redis, plusieurs instances) | |
