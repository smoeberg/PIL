# Browser acceptance

The browser acceptance suite exercises the built Next.js application in Chromium.
It is intentionally a small browser-level smoke gate, separate from the component
and API test suites.

## Covered flows

- The public landing page renders its student and teacher entry points.
- The login page renders both the magic-link and teacher-registration email fields.
- An unauthenticated visit to the teacher portal is redirected to the login page.
- Responsive portal checks run at 360, 390, 768 and 1280 CSS pixels; compact navigation is opened and checked for keyboard-accessible labels, 44 × 44 px targets and horizontal overflow.
- The exercised pages produce no uncaught browser JavaScript errors.

The authentication boundary is stubbed for the redirect check: this suite does not
replace API integration tests or claim to validate a real login, invitation, or
database-backed teaching workflow.

## CI

The CI workflow builds the production web app, installs the pinned Playwright
1.58.2 package into the runner's temporary directory, installs Chromium, and runs:

```sh
PLAYWRIGHT_MODULE_PATH="$RUNNER_TEMP/pil-playwright/node_modules/playwright" \
  pnpm --filter @pil/web test:browser
```

No Playwright dependency is added to the application's runtime or lockfile.

## Local run

Build the web app first, then install Playwright and Chromium into a temporary
directory and run the same command with `PLAYWRIGHT_MODULE_PATH` pointing to
that directory's `node_modules/playwright` package.
