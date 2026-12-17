# Documentation

Project documentation for NasserNet: architecture decisions, the Firestore data model, API contracts, Cash on Delivery order workflows, deployment/operations runbooks, and security notes.

Keep durable product and engineering documentation here so the codebase stays focused on implementation.

- `firebase-setup.md` — checklist for enabling Email/Password auth, creating the first admin user, downloading the service-account key, mapping values into `.env` files, and publishing Firestore security rules.
- `data-model.md` — Firestore collections, fields, validation rules, relationships, access rules, and composite indexes (matches the Pydantic and TypeScript schemas).
