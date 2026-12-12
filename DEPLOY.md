# Déployer DUOVERSE gratuitement

Coût : **0 €**. Aucun nom de domaine n'est nécessaire, les adresses `*.vercel.app` et `*.onrender.com` suffisent.

| Rôle | Service gratuit | Ce qu'il héberge |
|---|---|---|
| Code | GitHub | le dépôt, la CI et le réveil automatique |
| Base de données | Supabase (Free) | PostgreSQL |
| Serveur de jeu (API + temps réel) | Render (Free) | `apps/server` via `render.yaml` |
| Site web | Vercel (Hobby) | `apps/web` (Next.js) |

Les limites des offres gratuites, constatées en décembre 2026 (à revérifier sur chaque site, elles changent) :

- **Render Free** : le serveur s'endort après 15 minutes sans trafic, et le réveil prend de quelques secondes à environ une minute. Les 750 h gratuites par mois suffisent pour **un** service allumé en permanence.
- **Supabase Free** : 500 Mo de base, le projet est mis en pause après 7 jours d'inactivité, et il n'y a **pas de sauvegarde automatique**.
- **Comportement de DUOVERSE au redémarrage** : quand le serveur s'endort, les parties asynchrones sont conservées, et les parties en direct se mettent en pause puis reprennent à la reconnexion.

Ordre à suivre : Supabase → GitHub → Render → Vercel → réveil automatique. Compte environ 45 minutes.

---

## 1. Supabase (base de données)

1. Crée un compte sur https://supabase.com, puis clique sur **New project**.
2. Choisis la région **Frankfurt** ou **Paris** (proche des joueurs et du serveur Render). Note le mot de passe de la base.
3. Une fois le projet créé, clique sur **Connect**, puis sur **Session pooler**, et copie la chaîne de connexion. Elle ressemble à :
   `postgresql://postgres.xxxx:[MOT-DE-PASSE]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`
   Remplace `[MOT-DE-PASSE]`. C'est ta `DATABASE_URL`.
   > Utilise le **Session pooler** : il fonctionne en IPv4 depuis Render et accepte les migrations Prisma.
4. Tu n'as rien d'autre à configurer : les tables sont créées automatiquement au premier démarrage du serveur.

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
   - `DATABASE_URL` : la chaîne Supabase de l'étape 1 ;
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

- **Dépôt public** : sur GitHub, va dans **Settings**, puis **Secrets and variables**, **Actions**, onglet **Variables**, et crée `API_URL` = `https://duoverse-api.onrender.com`. Le workflow `keep-alive` appelle le serveur toutes les 14 minutes, ce qui le garde aussi actif côté Supabase. Note : GitHub désactive les tâches planifiées d'un dépôt resté sans commit pendant 60 jours.
- **Dépôt privé** : supprime `.github/workflows/keep-alive.yml` et crée à la place une tâche gratuite sur https://cron-job.org qui appelle `https://duoverse-api.onrender.com/api/health` toutes les 14 minutes.

## 7. Pendant la bêta

- **Mot de passe oublié** : il n'y a pas encore d'e-mail. Lance cette commande depuis ton ordinateur :
  ```bash
  DATABASE_URL="<chaîne Supabase>" pnpm --filter @duoverse/server admin:reset-password ami@exemple.fr NouveauMotDePasse
  ```
- **Sauvegardes** : l'offre gratuite de Supabase n'en fait pas. Exporte la base de temps en temps avec `pg_dump "<chaîne Supabase>" > sauvegarde.sql`, et garde ce fichier en lieu sûr, car il contient des données personnelles.
- **Logs** : ils sont consultables sur Render, dans l'onglet **Logs** du service.
- **Mises à jour** : chaque `git push` sur `main` redéploie automatiquement Render et Vercel.

## Quand passer au payant (plus tard)

| Signal | Solution | Coût indicatif |
|---|---|---|
| Le réveil gêne, ou plus de 500 Mo de données | Render Starter et/ou Supabase Pro | à partir d'environ 7 $ et 25 $/mois |
| Besoin d'un vrai lien | Nom de domaine | environ 10 €/an |
| Plusieurs centaines de joueurs simultanés | voir ARCHITECTURE.md §8 (Redis, plusieurs instances) | |
