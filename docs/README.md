# Documentation

Project documentation for NasserNet: architecture decisions, the Firestore data model, API contracts, Cash on Delivery order workflows, deployment/operations runbooks, and security notes.

Keep durable product and engineering documentation here so the codebase stays focused on implementation.

- `owner-guide.md` — running the store day to day, without programming.
- `client-handover.md` — moving Firebase, Cloudinary, Telegram and GitHub to the client, then free hosting.
- `deploy.md` — start here to go live: tests, Firestore, API, storefront, checks and going back.
- `known-issues.md` — what is not verified yet, and accepted limits.
- `firebase-setup.md` — checklist for enabling Email/Password auth, creating the first admin user, downloading the service-account key, mapping values into `.env` files, and publishing Firestore security rules.
- `data-model.md` — Firestore collections, fields, validation rules, relationships, access rules, and composite indexes (matches the Pydantic and TypeScript schemas).
