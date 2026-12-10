import { execFileSync } from 'node:child_process';
import { BACKEND_DIR, DATABASE_URL, PYTHON } from './environment';

export interface Replication {
  title: string;
  responsible: string;
  institution: string;
  subjects: number;
}

/** Initial data of the acceptance criteria. Names are distinctive so that leaks can be detected. */
export const INITIAL: Replication[] = [
  { title: 'Title-R1', responsible: 'Responsible-R1', institution: 'Institution-A', subjects: 10 },
  { title: 'Title-R2', responsible: 'Responsible-R2', institution: 'Institution-A', subjects: 5 },
  { title: 'Title-R3', responsible: 'Responsible-R3', institution: 'Institution-B', subjects: 7 },
];

export interface ParticipationRequest {
  email: string;
  message: string;
  status?: 'pending' | 'approved' | 'rejected';
}

function run(
  action: 'reset' | 'add' | 'break' | 'publish' | 'unpublish' | 'requests' | 'accounts',
  rows: (Replication | ParticipationRequest)[] = [],
): void {
  execFileSync(PYTHON, ['e2e_data.py', action, JSON.stringify(rows)], {
    cwd: __dirname,
    // The script uses the models of the backend.
    env: { ...process.env, DATABASE_URL, PYTHONPATH: BACKEND_DIR },
    stdio: 'pipe',
  });
}

/** Replaces all the replications of the portal. */
export const resetData = (rows: Replication[]) => run('reset', rows);

export const addData = (rows: Replication[]) => run('add', rows);

/** Replaces all the participation requests of the portal. */
export const resetRequests = (rows: ParticipationRequest[]) => run('requests', rows);

/** Forgets which accounts were sent the confirmation of the registration, so that the next sign-in sends it. */
export const resetAccounts = () => run('accounts');

/** Publishes the details of a sample experiment. */
export const publishExperiment = () => run('publish');

/** Removes the details of the experiment, as if they had not been published yet. */
export const unpublishExperiment = () => run('unpublish');

/** Makes the figures unavailable by dropping the table. `resetData` repairs the database. */
export const breakDatabase = () => run('break');
