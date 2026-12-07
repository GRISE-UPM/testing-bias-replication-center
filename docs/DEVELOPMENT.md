# Development

Technical documentation for developers. Concepts, requirements and architecture decisions are in [CONCEPTS.md](CONCEPTS.md), [NON-FUNCTIONAL-REQUIREMENTS.md](NON-FUNCTIONAL-REQUIREMENTS.md) and [ARCHITECTURE.md](ARCHITECTURE.md); how the tests work is in [TESTING.md](TESTING.md).

## Structure
- `backend/`: Python API (FastAPI, SQLAlchemy; SQLite while developing, PostgreSQL later through `DATABASE_URL`).
- `frontend/`: Angular application.
- `e2e/`: end-to-end tests (Playwright).
- `aws-scripts/`: scripts and instructions to set up Amazon Cognito (see its README).
- `docs/`: documentation.

## Run locally
Backend (http://localhost:8000):
```
cd backend
pip install -r requirements.txt
python -m app.seed        # loads SAMPLE data, not real project data
export AUTH_MODE=cognito  # optional, needed to log in (Windows CMD: set AUTH_MODE=cognito); see Authentication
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

## Authentication
Authentication uses Amazon Cognito (decision D6): the SPA signs in at the Cognito Hosted UI (authorization code + PKCE) and the API validates the Access Token (`AUTH_MODE=cognito`; see `aws-scripts/README.md`). Without that variable nobody is authenticated. There is no development login: backend tests substitute the user, and the end-to-end tests start the backend with their own substitute for Cognito (`e2e/e2e_server.py`).

## Implemented stories
- [#3](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/3) Basic dashboard on the landing page (`GET /api/stats`, no authentication).
- [#1](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/1) Experiment details for interested researchers (`GET /api/experiment`, `POST /api/experiment/email`). The email is only logged until Amazon SES is integrated (#48).
- [#34](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/34) Simplified dashboard for logged-in users (`GET /api/replications`, requires authentication). Participants and organizers see it until their own dashboards exist (#39, #2).
- [#4](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/4) Validation of participation requests by organizers (`GET /api/participation-requests`, `POST /api/participation-requests/{id}/decision`). Approving adds the user to the Cognito group `participant` (needs AWS credentials; see `aws-scripts/README.md`). The email to the organizers is #37.
- [#7](https://github.com/GRISE-UPM/testing-bias-replication-center/issues/7) Request to join the project (`POST /api/participation-requests`, `GET /api/participation-requests/mine`), from the option "Participate" for interested researchers. The confirmation email is #46.
