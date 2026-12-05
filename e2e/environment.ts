import path from 'node:path';

/** Settings of the end-to-end tests, isolated from the development servers and database. */
export const BACKEND_DIR = path.resolve(__dirname, '../backend');
export const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
export const BACKEND_PORT = 8001;
export const FRONTEND_PORT = 4201;
export const PYTHON = process.env['PYTHON'] ?? 'python';
/** Identifiers of a User Pool that does not exist: the tests never contact AWS. */
export const COGNITO = {
  region: 'us-east-1',
  userPoolId: 'us-east-1_E2E',
  clientId: 'e2e-client',
  domain: 'https://e2e.auth.invalid',
};
export const DATABASE_URL = `sqlite:///${path.join(__dirname, 'e2e.db')}`;
