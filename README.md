# MarchéPro — gestion de grossiste alimentaire

Application full-stack responsive pour un grossiste alimentaire : tableau de bord, POS, unités multiples, catalogue, clients, fournisseurs, factures fournisseur, achats, commandes, caisses et rapports. L’interface React + TypeScript lit et modifie uniquement les données servies par FastAPI et enregistrées dans PostgreSQL.

## Démarrer avec Docker

```bash
docker compose up --build
```

- Application : <http://localhost:3001>
- API et documentation interactive : <http://localhost:8000/docs>
- Contrôle API + base de données : <http://localhost:8000/api/health>

La base démarre sans données commerciales préremplies ni compte administrateur par défaut. Après le premier démarrage, créez le premier administrateur dans un terminal :

```bash
docker compose exec api python -m app.create_admin --email admin@example.com --name "Administrateur"
```

Le mot de passe est demandé de façon interactive et doit contenir au moins 12 caractères. Connectez-vous ensuite à <http://localhost:3001>. Le superadministrateur peut créer et désactiver les comptes employés depuis **Équipe**.

Les connexions utilisent des sessions aléatoires stockées sous forme hachée et un cookie `HttpOnly`, `SameSite=Lax`, valide 12 heures. Les comptes employés créés par l’administrateur doivent changer leur mot de passe temporaire à la première connexion. Les mutations vérifient également l’origine de la requête. Pour un déploiement HTTPS, définissez `COOKIE_SECURE=true` et configurez `APP_ORIGINS` avec les origines de votre interface/API. Le superadministrateur gère les données, achats, rapports et équipe; les employés utilisent le POS et leurs propres ventes et sessions de caisse. Ces restrictions sont appliquées par l’API, pas seulement par l’interface.

Ajoutez vos produits, clients et fournisseurs dans l’interface. Les achats augmentent le stock; les ventes utilisent les unités et prix stockés, contrôlent les disponibilités et diminuent le stock converti. Les rapports et les alertes sont agrégés depuis PostgreSQL.

Depuis **Commandes**, chaque vente dispose d’un reçu imprimable identifié par `REC-xxxxxx`. Un superadministrateur ou l’employé propriétaire peut créer un bon de livraison à partir d’une vente réglée en espèces ou par carte; le document enregistre le nom du client et son matricule fiscal et conserve une copie des lignes vendues. Une vente à crédit ne peut pas produire de bon de livraison. Chaque reçu ne peut avoir qu’un seul bon associé.

### Factures fournisseurs

La rubrique **Factures fournisseurs** permet à un utilisateur authentifié d’importer un original JPG, JPEG ou PNG (10 Mo maximum), de l’associer à un fournisseur et de renseigner la date et la référence si elles sont connues. Les originaux sont conservés sans modification dans le volume Docker `supplier_invoice_data`, en dehors du répertoire servi par Nginx; leur consultation passe par une route API authentifiée. Les empreintes SHA-256 empêchent de réimporter exactement le même fichier. L’historique conserve l’import et les modifications de métadonnées.

Les utilisateurs de cette installation partagent la même entreprise (modèle mono-grossiste choisi pour ce projet). Ils peuvent consulter les factures de l’entreprise; un employé ne peut modifier que les métadonnées de ses propres imports, tandis que le superadministrateur peut corriger toutes les factures. Le superadministrateur filtre la liste par fournisseur et date d’import, choisit un mois/une année et télécharge un PDF comptable qui inclut les informations fournisseur et l’image originale de chaque facture de la période. Configurez `BUSINESS_NAME` pour afficher le nom légal du grossiste dans l’export. L’export concerne les factures importées durant le mois sélectionné, pas nécessairement leur date de facture.

L’extraction automatique des articles, l’OCR/LLM et la création de produits avec validation humaine ne sont pas inclus dans cette première phase.

Le backend est séparé en `backend/app/models.py`, `schemas.py`, `services.py`, `invoice_services.py` et `controllers/`. Les services sont compilés et démarrés via Docker Compose.

## Développement frontend sans Docker

```bash
npm install
npm run dev
```
