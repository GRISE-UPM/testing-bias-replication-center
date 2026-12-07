# Testing

How the acceptance criteria (AC) of the user stories are checked, and where the automated tests stop.

## End-to-end tests
They check the acceptance criteria of the user stories in a real browser. Playwright starts its own backend (port 8001) and frontend (port 4201) with a separate database (`e2e/e2e.db`), so development data are not touched. They also run in GitHub Actions on every pull request.

With the backend dependencies installed in the active Python environment:
```
(cd frontend && npm ci)
cd e2e
npm ci
npx playwright install chromium   # only the first time
npm run e2e                       # add -- --ui for the interactive mode
```
If the Python command is not `python`, set the `PYTHON` environment variable.

## Exceptions: criteria that are not strictly end to end
Amazon Cognito (decision D6) cannot be used in the automated tests: it needs AWS credentials, and registering needs a real mailbox to confirm the account. The tests replace it with a substitute that answers like Cognito (`e2e/e2e_server.py` for the backend and for the user directory; routes in the tests for the Hosted UI and the token endpoint). The criteria below therefore check only the portal's side: the request it sends to Cognito and what it shows when Cognito returns.

| Criteria | Issue | Checked automatically | Checked by hand |
|---|---|---|---|
| AC11, AC12 | #24 | "Register" opens the sign-up page with the right parameters; returning from Cognito leaves the user logged in as interested | The real sign-up form and the confirmation of the account |
| AC14, AC19, AC21 | #24 | The account area is built from the session the portal keeps (email and groups of the ID token); a refused renewal or a 401 ends the session; logging out asks Cognito to sign out | The real claims of the ID token, that Cognito really refuses a disabled user, and the real sign-out |
| AC5 to AC10, AC20 | #34 | The portal shows the list of replications instead of the figures while a session exists, and the figures again after logging out or when the session is revoked | The real login that creates the session |
| AC30 to AC32 | #1 | The page of the experiment details, with the sample data and with the details missing or failing | The real login that gives access to the page |
| AC15 to AC18, AC22 to AC25 | #4, #7 | The pages and endpoints of the requests, that approving asks the directory to add the user to the group, and that the portal renews the session and shows the new role | That Cognito really changes the group (permission on the User Pool) and that the renewed token carries it |

#24 has not been tried against a real Cognito: only the portal's side is tested. When `aws-scripts/cognito.sh` is replaced by AWS CDK, a temporary Cognito will be deployed for each pull request and destroyed when it is merged. Then these tests have to be reviewed, and the manual checks of the table done there.

## Other tests
- Backend: `pytest` in `backend/`. The authenticated user is substituted with `app.dependency_overrides[current_user]`.
- Frontend: `npm test` in `frontend/` (vitest).
