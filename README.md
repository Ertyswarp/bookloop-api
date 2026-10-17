# BookLoop API

Backend REST de **BookLoop**, une application web permettant aux utilisateurs de partager, prêter et emprunter des livres entre particuliers.

Ce projet est développé dans le cadre du module **Software Engineering — ESILV**.

## 1. Technologies utilisées

- **Node.js 24** — Environnement d'exécution JavaScript
- **Express 5** — Framework pour l'API REST
- **TypeScript** — Langage du backend
- **PostgreSQL 17** — Base de données relationnelle
- **Prisma ORM 6.19.3** — Modèles, accès aux données et migrations
- **Docker / Docker Compose** — Conteneurisation de l'API et de PostgreSQL
- **JWT + bcrypt** — Authentification et sécurité
- **Zod** — Validation des données
- **Vitest + Supertest** — Tests automatisés

## 2. Prérequis

Avant de commencer, installer :

- Git
- Node.js 24 et npm
- Docker Desktop
- Visual Studio Code (recommandé)

Vérifier les installations :

```bash
node -v
npm -v
git --version
docker --version
docker compose version
```

**Note Windows :** si PowerShell bloque la commande `npm` à cause de sa politique d'exécution, utiliser `npm.cmd` à la place de `npm`, et `npx.cmd` à la place de `npx`.

Les commandes ci-dessous sont présentées pour PowerShell.

## 3. Cloner le projet

```powershell
git clone https://github.com/Ertyswarp/bookloop-api.git
cd bookloop-api
```

Installer les dépendances :

```powershell
npm.cmd ci
```

`npm ci` installe les dépendances à partir du fichier `package-lock.json` afin de reproduire les versions utilisées dans le projet.

## 4. Configurer les variables d'environnement

Créer un fichier `.env` à la racine du projet.

Il est possible de partir du fichier `.env.example` :

```powershell
Copy-Item .env.example .env
```

Configurer les variables suivantes :

```dotenv
DB_PASSWORD=choisir_un_mot_de_passe_local
DATABASE_URL="postgresql://bookloop:choisir_un_mot_de_passe_local@localhost:5432/bookloop?schema=public"
PORT=3000

JWT_SECRET=remplacer_par_un_secret_aleatoire
JWT_EXPIRES_IN=1h
```

Le mot de passe dans `DATABASE_URL` doit correspondre à `DB_PASSWORD`. En cas de caractères spéciaux, encoder correctement le mot de passe dans l'URL PostgreSQL.

Générer un secret JWT aléatoire :

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copier la valeur obtenue dans `JWT_SECRET`.

**Sécurité :** ne jamais envoyer `.env`, `.env.test`, un mot de passe ou un JWT sur GitHub.

## 5. Démarrer PostgreSQL avec Docker

Ouvrir Docker Desktop et attendre que Docker Engine soit opérationnel.

Démarrer uniquement PostgreSQL :

```powershell
docker compose up -d db
```

Vérifier son état :

```powershell
docker compose ps
```

Le conteneur `bookloop-db` doit être démarré et afficher l'état `healthy`.

La base de données principale s'appelle `bookloop` et utilise le port `5432`.

Les données sont conservées dans un volume Docker persistant.

## 6. Initialiser la base de données

Le schéma Prisma est défini dans :

```text
prisma/schema.prisma
```

Les migrations sont versionnées dans :

```text
prisma/migrations/
```

Appliquer les migrations existantes :

```powershell
npx.cmd prisma migrate deploy
```

Générer Prisma Client :

```powershell
npx.cmd prisma generate
```

**Important :** lors de l'installation du projet, utiliser `prisma migrate deploy` pour appliquer les migrations existantes. Ne pas utiliser `prisma migrate dev --name init_bookloop` pour recréer la migration initiale.

Pour visualiser les modèles :

```powershell
npx.cmd prisma studio
```

Prisma Studio est généralement accessible sur :

http://localhost:5555

### Modèles actuellement définis

| Modèle | Description |
|---|---|
| User | Utilisateurs, profils et rôles |
| Book | Catalogue de livres |
| Loan | Demandes d'emprunt et prêts |
| Review | Évaluations et réputation |
| Report | Signalements |
| AuditLog | Historique des actions sensibles |

## 7. Lancer le backend en développement

S'assurer que PostgreSQL fonctionne dans Docker.

Démarrer l'API :

```powershell
npm.cmd run dev
```

L'API sera accessible sur :

http://localhost:3000

Endpoints de vérification :

**GET `/api/health`**

Réponse attendue :

```json
{
  "status": "ok",
  "service": "bookloop-api"
}
```

**GET `/api/health/db`**

Réponse attendue :

```json
{
  "status": "ok",
  "database": "connected"
}
```

Le deuxième endpoint vérifie la connexion à PostgreSQL.

## 8. Lancer l'API avec Docker

Le backend possède également un `Dockerfile`.

Pour exécuter Express et PostgreSQL dans Docker :

1. Arrêter le serveur Express éventuellement lancé sur Windows.
2. Vérifier la configuration du fichier `.env`.
3. Construire et démarrer les conteneurs.

```powershell
docker compose build api
docker compose up -d
```

Afficher les conteneurs :

```powershell
docker compose ps
```

Afficher les logs de l'API :

```powershell
docker compose logs --tail=50 api
```

Le backend sera accessible sur :

http://localhost:3000

**Attention :** dans Docker Compose, la connexion PostgreSQL utilise le nom du service `db` au lieu de `localhost`.

Ne pas lancer simultanément Express sur Windows et Express dans Docker avec le même port `3000`.

Pour arrêter les services :

```powershell
docker compose down
```

Ne pas utiliser `docker compose down -v` sauf si la suppression des volumes et des données PostgreSQL est volontaire.

## 9. Endpoints REST actuellement disponibles

| Méthode | Endpoint | Description | Authentification |
|---|---|---|---|
| GET | `/api/health` | État de l'API | Non |
| GET | `/api/health/db` | État de la connexion PostgreSQL | Non |
| POST | `/api/auth/register` | Inscription | Non |
| POST | `/api/auth/login` | Connexion et génération d'un JWT | Non |
| GET | `/api/auth/me` | Profil de l'utilisateur connecté | JWT |
| GET | `/api/admin/test` | Test temporaire du RBAC | ADMIN |

La route `/api/admin/test` est temporaire et sera retirée avant la livraison finale.

### Exemple d'inscription

**POST `/api/auth/register`**

```json
{
  "name": "Alice",
  "email": "alice@example.com",
  "password": "TestPassword123!"
}
```

### Exemple de connexion

**POST `/api/auth/login`**

```json
{
  "email": "alice@example.com",
  "password": "TestPassword123!"
}
```

Une connexion réussie retourne un JWT et les informations publiques du compte.

### Utiliser une route protégée

Envoyer le JWT dans l'en-tête HTTP :

```http
Authorization: Bearer <JWT>
```

Les rôles définis sont :

- `USER` : utilisateur standard
- `ADMIN` : administrateur

Les nouveaux comptes sont créés avec le rôle `USER`.

Pour tester les endpoints REST, utiliser Thunder Client, Postman ou un autre client HTTP.

## 10. Configurer les tests automatisés

Les tests d'intégration utilisent une base séparée appelée `bookloop_test`.

**Ne pas utiliser la base principale `bookloop` pour les tests qui créent ou suppriment des données.**

### 10.1 Créer la base de test

Avec PostgreSQL démarré :

```powershell
docker exec bookloop-db psql -U bookloop -d postgres -c "CREATE DATABASE bookloop_test;"
```

La création est à effectuer une seule fois. Si la base existe déjà, ne pas la recréer.

### 10.2 Appliquer les migrations à la base de test

Dans PowerShell :

```powershell
$env:DATABASE_URL = (Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1) -replace '^DATABASE_URL=', ''
$env:DATABASE_URL = $env:DATABASE_URL.Trim('"') -replace '/bookloop\?', '/bookloop_test?'
```

Vérifier la base ciblée sans afficher les identifiants :

```powershell
([uri]$env:DATABASE_URL).AbsolutePath
```

Le résultat doit être :

```text
/bookloop_test
```

Si la base ciblée est correcte :

```powershell
npx.cmd prisma migrate deploy
```

Puis supprimer la variable temporaire :

```powershell
Remove-Item Env:DATABASE_URL
```

### 10.3 Créer `.env.test`

Créer un fichier `.env.test` à la racine :

```dotenv
DATABASE_URL="postgresql://bookloop:mot_de_passe_local@localhost:5432/bookloop_test?schema=public"
JWT_SECRET=secret_aleatoire_distinct_pour_les_tests
NODE_ENV=test
```

Le mot de passe PostgreSQL est le même que celui de la base de développement.

Utiliser un secret JWT d'au moins 32 caractères.

Le fichier `.env.test` est ignoré par Git.

### 10.4 Exécuter les tests

```powershell
npm.cmd run test
```

Les tests utilisent Vitest et Supertest.

Tests automatisés actuellement implémentés :

- Health API : 2 tests
- Authentification : 8 tests
- RBAC : 3 tests

**Total actuel : 13 tests.**

La configuration de Vitest se trouve dans `vitest.config.mts` et l'initialisation des tests dans `tests/setup.ts`.

## 11. Vérifier et compiler le projet

Vérification TypeScript :

```powershell
npm.cmd run typecheck
```

Compilation du backend :

```powershell
npm.cmd run build
```

Exécution des tests :

```powershell
npm.cmd run test
```

Ces vérifications sont recommandées avant chaque Pull Request.

## 12. Structure du projet

```text
bookloop-api/
├── src/
│   ├── config/
│   │   └── prisma.ts
│   ├── middlewares/
│   │   ├── auth.middleware.ts
│   │   ├── role.middleware.ts
│   │   └── error.middleware.ts
│   ├── modules/
│   │   └── auth/
│   │       ├── auth.routes.ts
│   │       ├── auth.controller.ts
│   │       ├── auth.service.ts
│   │       ├── auth.schema.ts
│   │       └── admin-test.routes.ts
│   ├── app.ts
│   └── server.ts
├── prisma/
│   ├── schema.prisma
│   └── migrations/
├── tests/
│   ├── setup.ts
│   ├── health.test.ts
│   ├── auth.test.ts
│   └── rbac.test.ts
├── Dockerfile
├── .dockerignore
├── docker-compose.yml
├── prisma.config.ts
├── vitest.config.mts
├── tsconfig.json
├── package.json
└── README.md
```

### Architecture des modules

Le backend suit une architecture modulaire :

- `routes` : définit les endpoints REST.
- `controllers` : traite les requêtes et les réponses HTTP.
- `services` : contient la logique métier.
- `schemas` : valide les données avec Zod.
- `middlewares` : authentification, autorisation et gestion des erreurs.
- `prisma` : modèles et accès PostgreSQL.

## 13. Collaboration GitHub

Dépôt backend :

https://github.com/Ertyswarp/bookloop-api

Dépôt frontend :

https://github.com/Ertyswarp/bookloop-app

Pour développer une fonctionnalité, utiliser de préférence une branche dédiée :

```powershell
git switch main
git pull origin main
git switch -c feature/nom-fonctionnalite
```

Après les modifications :

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test
git add .
git diff --cached --check
git commit -m "feat: description de la fonctionnalite"
git push -u origin feature/nom-fonctionnalite
```

Créer ensuite une Pull Request vers `main` pour permettre la revue du code avant l'intégration.

Ne pas envoyer sur GitHub les fichiers `.env`, `.env.test`, les JWT ou les mots de passe.


**Note pour Windows PowerShell :** si les commandes `npm` ou `npx` sont bloquées par la politique d'exécution des scripts PowerShell, utilisez respectivement `npm.cmd` et `npx.cmd`.

Exemple :

```powershell
npm.cmd install
npm.cmd run dev
npx.cmd prisma generate
```

Les deux formes exécutent les mêmes outils. Sur Linux et macOS, utilisez simplement `npm` et `npx`.



## 14. État actuel du projet

### Déjà réalisé

- Initialisation Node.js / Express / TypeScript
- Configuration PostgreSQL avec Docker
- Modèles Prisma et migration initiale
- Authentification par inscription et connexion JWT
- Protection des routes
- Contrôle d'accès `USER` / `ADMIN`
- Gestion globale des erreurs
- Tests automatisés Health, Auth et RBAC
- Dockerisation du backend

### Fonctionnalités encore à développer

- Gestion des profils utilisateurs
- Catalogue personnel de livres
- Recherche et filtre géographique
- Demandes et cycle de prêt
- Notifications et rappels d'échéance
- Évaluations et réputation
- Signalements et modération
- Fonctionnalités RGPD et journal d'audit complet

### Travaux techniques restant à finaliser

- Renforcement de la sécurité et vérification des dépendances
- Durcissement de l'image Docker
- Retrait des routes temporaires de test
- Tests des nouveaux modules
- Documentation et préparation du déploiement
- Validation de l'architecture multi-instance prévue dans le SDD

Le backend est actuellement **initialisé et opérationnel pour le développement**, mais les fonctionnalités métier et les configurations nécessaires à une mise en production ne sont pas terminées.

---

**Projet BookLoop — ESILV Software Engineering**