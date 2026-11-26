# DairyScan workspace guidance

- Mobile client: Expo + React Native + TypeScript under `apps/mobile`.
- Backend: Express + TypeScript under `apps/api`; Neon credentials must remain server-side.
- Keep API response and database schema changes aligned.
- Run `npm run typecheck` from the repository root after code changes.
