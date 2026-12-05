import path from 'node:path';

/** Settings of the end-to-end tests, isolated from the development servers and database. */
export const BACKEND_DIR = path.resolve(__dirname, '../backend');
export const FRONTEND_DIR = path.resolve(__dirname, '../frontend');
export const BACKEND_PORT = 8001;
export const FRONTEND_PORT = 4201;
export const PYTHON = process.env['PYTHON'] ?? 'python';
export const DATABASE_URL = `sqlite:///${path.join(__dirname, 'e2e.db')}`;
