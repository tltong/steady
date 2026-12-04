# rhx coding standard

## Feature placement and synchronization

Backend functionality belongs in the top-level `functions/` directory. Web functionality belongs in the top-level `public/` directory. Give each feature its own directory under `functions/features/` or `public/features/`, as appropriate.

Group related features by product area under `functions/features/<area>/<feature>/` and `public/features/<area>/<feature>/`. Create an area folder when there are multiple related features. Keep standalone features directly under `features/`. Use matching area and feature names in both trees when a feature spans the web and backend.

When a feature exists in both trees, keep its backend and web implementations synchronized. Update both sides together whenever shared behavior, data models, or the contract between them changes.

## Feature structure and dependencies

Expose each feature's public JavaScript API through a single `<feature>_module.js` file at the root of its directory. Code outside the feature must import through that file. Wire concrete repositories and gateways in the root module and avoid circular dependencies between features.

Use the subdirectories the feature needs.

| Subdirectory | What belongs there |
| --- | --- |
| `domain/` | Models, business rules, validation, and repository or gateway interfaces. Keep this code independent of `application/`, `infrastructure/`, UI code, and external services. |
| `application/` | Use cases and workflows that coordinate domain rules with repositories and gateways. |
| `infrastructure/` | Concrete repositories and gateways, data mapping, and adapters for external services. |
| `pages/` | Page entry points and page-specific code. Keep a page's HTML, JavaScript, and CSS together under `pages/<page_name>/`. Group admin screens under `pages/admin/`. |
| `components/` | UI components used within the feature. |
| `config/` | Settings, defaults, and templates owned by the feature. |
| `auth/` | Feature-specific authentication flows and session handling. |

Consolidate reusable components shared across features in `utils/`.

## Shared UI components

Before building a complex UI component, check whether an existing component can be reused or extended. Keep UI components shared across features in `public/utils/ui/<component_name>/`, with their JavaScript and CSS together. Pass in data and callbacks so shared UI components stay independent of Firebase and feature logic. Keep components used within one feature in that feature's `components/` directory.

## Database ownership and access

Each application-owned Firestore collection, subcollection, or standalone document must have one owning feature. Pages, other features, and Cloud Functions must use the owning feature's public API to read, write, query, or subscribe to its data.

Keep Firestore paths, queries, and data mapping in the owning feature's `infrastructure/` repositories. Those repositories must perform all database operations through the CRUD utilities in `utils/firebase`.

### Feature data schemas

A feature's Firestore schema should contain the data it needs to carry out its responsibilities. When a relationship between datasets must be stored, define a separate linking schema that references the records by stable ID and holds any relationship-specific fields. Assign the linking schema to one owning feature and access it through that feature's public API.

For example, a guardian–student link can store `guardianId`, `studentId`, and the status of the relationship.

## Authentication and authorization

Perform all authentication operations through the utilities in `utils/firebase`. Validate inputs at feature entry points. Enforce permissions in Cloud Functions for server operations and in Firestore Security Rules for browser access.

## LLM access

Route all LLM calls through `utils/llm/llm_utils.js`. This wrapper delegates to the corresponding `<llm>_util.js` implementation in the same directory.

## HTTP-triggered Firebase Cloud Functions

Before implementing an HTTP-triggered Firebase Cloud Function, explain why it is needed and obtain explicit approval. If the function will allow public invocation, include why public access is needed in the approval request. Obtain explicit approval before expanding public invocation access for an existing HTTP function.

## Data compatibility

Keep existing Firestore documents readable as schemas evolve. Define how stored data and deployed clients will transition before introducing a breaking change.

## Retry safety

Make retried operations idempotent, especially operations that award rewards, process payments, or generate practice. Use atomic writes when related updates must succeed together.

## Testing

Cover changes to business rules and public feature behavior with focused tests. Use the Firebase Emulator to verify changes to security rules, queries, and transactions.

## Secrets

Store credentials and provider keys exclusively in backend secret storage. Redact them from logs.
