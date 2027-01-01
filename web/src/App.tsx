import type { Health } from '@house/shared';
import { useEffect, useState } from 'react';

/** Placeholder until the board (B5): shows that the web app and the server can talk to each other. */
export function App() {
  const [status, setStatus] = useState('Checking the server…');
  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json() as Promise<Health>)
      .then((h) => setStatus(h.database.ok ? 'The server is running.' : 'The server has a database problem.'))
      .catch(() => setStatus('The server isn’t answering.'));
  }, []);
  return (
    <main>
      <h1>House Projects</h1>
      <p>{status}</p>
    </main>
  );
}
