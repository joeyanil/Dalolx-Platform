# /login

- **Area:** auth
- **Purpose:** Sign in and return to where you were.
- **Data:** Supabase auth.
- **States covered:** Wrong credentials: nudge + message; too many attempts: message.
- **Main actions:** Sign in, forgot password, create account.
- **Notes:** Form disabled until scripts load; method=post.

See `docs/DESIGN_SYSTEM.md` for components and states; results per page are in `TEST_REPORT.md`.
