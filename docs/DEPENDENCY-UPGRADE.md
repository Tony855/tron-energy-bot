# Runtime and dependency upgrade policy

## Supported runtime and database matrix

- Node.js 24 LTS and Node.js 26 LTS are supported and CI-tested.
- Fresh installs use the NodeSource 26.x channel.
- The application engine range is Node.js >=24 <27; Node.js 22 and older are unsupported.
- MariaDB 11.4 LTS and 11.8 LTS are CI-tested. This does not authorize an in-place production database upgrade.

## Direct application dependencies

The committed `package-lock.json` is the reproducible source of truth. Current direct dependency ranges are declared in `package.json`; CI resolves and tests the lockfile.

| Package | Current declared line |
|---|---:|
| bcryptjs | ^3.0.3 |
| dotenv | ^18.0.10 |
| express | ^5.3.0 |
| grammy | ^1.48.0 |
| helmet | ^8.3.0 |
| jsonwebtoken | ^9.0.3 |
| mysql2 | ^3.26.6 |
| socket.io | ^4.8.4 |

Express 5 is already the current application dependency. The former Express 4 migration gate is historical and no longer applies to this main branch. Continue to preserve regression coverage for HTTP routing, malformed request bodies, webhook raw-body signatures, authentication/authorization, static Mini App serving, Socket.IO attachment, and graceful shutdown when changing Express or its middleware.

## Installation and reproducibility

- Fresh installation and staged upgrades use `npm ci`, not mutable `npm install`.
- CI blocks high and critical npm audit findings.
- Dependabot checks npm packages and GitHub Actions weekly. Patch/minor updates may be grouped; major updates require isolated review.
- Do not auto-merge major dependency updates. Require the full Node.js 24/26 × MariaDB 11.4/11.8 matrix and relevant application-level compatibility tests.

## Production change boundary

CI validation is not production acceptance. Operating-system and production database upgrades require a separately verified encrypted backup, isolated restore rehearsal, maintenance window, and an approved recovery plan. Do not infer production schema state from CI results.
