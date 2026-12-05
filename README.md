# Replication Center

Web portal for the UPM–ESPE project on replicating software engineering experiments. Architecture decisions, concepts and requirements are in [`docs/`](docs/).

## Structure
- `backend/`: Python API (FastAPI, SQLAlchemy; SQLite while developing, PostgreSQL later through `DATABASE_URL`).
- `frontend/`: Angular application.
- `e2e/`: end-to-end tests (Playwright).

## Run locally
Backend (http://localhost:8000):
```
cd backend
pip install -r requirements.txt
python -m app.seed        # loads SAMPLE data, not real project data
set AUTH_MODE=dev         # Windows (Linux/macOS: export AUTH_MODE=dev). TEMPORARY login, development only
python -m uvicorn app.main:app --port 8000
python -m pytest          # tests
```
Frontend (http://localhost:4200, proxies `/api` to the backend):
```
cd frontend
npm install
npm start
npm test
```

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

## Implemented stories
- [#3](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/3) Simplified dashboard on the landing page (`GET /api/stats`, no authentication).
- [#1](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/1) Experiment details for interested researchers (`GET /api/experiment`, `POST /api/experiment/email`). The email is only logged until Amazon SES is integrated.
- [#7](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/7) and [#4](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/4) Request to join the project and its validation by organizers (`/api/participation-requests`).

## Authentication
Authentication uses Amazon Cognito (decision D6): the SPA signs in at the Cognito Hosted UI (authorization code + PKCE) and the API validates the Access Token (`AUTH_MODE=cognito`; see `aws-scripts/README.md`). For work without AWS, `AUTH_MODE=dev` lets the backend identify the user from the `X-Dev-User: email:role` header (roles: `interested`, `participant`, `organizer`). Without that variable nobody is authenticated. Never enable it in a deployed environment.
