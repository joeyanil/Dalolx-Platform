# /reset-password

- **Area:** auth
- **Purpose:** Recover access.
- **Data:** Supabase recovery.
- **States covered:** Same answer for any email; expired link state.
- **Main actions:** Send link, set new password.

See `docs/DESIGN_SYSTEM.md` for components and states; results per page are in `TEST_REPORT.md`.
