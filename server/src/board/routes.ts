// Every change answers with the whole board. It's small, and it saves the app from guessing what else moved.
import { Move, NewProject, ProjectPatch } from '@house/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { DB } from '../db/index.js';
import { attachPictures } from '../pictures/store.js';
import { createProject, deleteProject, moveProject, patchProject, readBoard, restoreProject } from './projects.js';

const Id = z.object({ id: z.coerce.number().int().positive() });
const idOf = (req: FastifyRequest) => Id.parse(req.params).id;

export function boardRoutes(app: FastifyInstance, db: DB): void {
  app.get('/api/projects', async () => readBoard(db));

  app.post('/api/projects', async (req, reply) => {
    const input = NewProject.parse(req.body);
    const id = db.transaction(() => {
      const id = createProject(db, input);
      attachPictures(db, id, input.pictures ?? []);
      return id;
    })();
    return reply.code(201).send({ id, board: readBoard(db) });
  });

  /** A change to the project in the address, answered with the board. */
  const change = (method: 'POST' | 'PATCH' | 'DELETE', url: string, run: (id: number, body: unknown) => void) =>
    app.route({
      method,
      url,
      handler: async (req) => {
        run(idOf(req), req.body);
        return { board: readBoard(db) };
      },
    });

  change('PATCH', '/api/projects/:id', (id, body) => patchProject(db, id, ProjectPatch.parse(body)));
  change('POST', '/api/projects/:id/move', (id, body) => moveProject(db, id, Move.parse(body).number));
  change('DELETE', '/api/projects/:id', (id) => deleteProject(db, id));
  change('POST', '/api/projects/:id/restore', (id) => restoreProject(db, id));
}
