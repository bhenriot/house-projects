// Every change answers with the whole board. It's small, and it saves the app from guessing what else moved.
import { ByPerson, MarkRead, Move, NewComment, NewProject, NewStep, ProjectPatch, StepPatch } from '@house/shared';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { askFill, queueFill, retry } from '../ai/jobs.js';
import type { DB } from '../db/index.js';
import { attachPictures } from '../pictures/store.js';
import { addComment, editComment, markRead, setCommentDeleted } from './comments.js';
import { createProject, deleteProject, moveProject, patchProject, readBoard, restoreProject } from './projects.js';
import { addStep, moveStep, patchStep, setStepDeleted } from './steps.js';

const Id = z.object({ id: z.coerce.number().int().positive() });
const idOf = (req: FastifyRequest) => Id.parse(req.params).id;

/** `kick` wakes up the worker. Without it (no Claude token) nothing starts by itself. */
export function boardRoutes(app: FastifyInstance, db: DB, kick?: () => void): void {
  app.get('/api/projects', async () => readBoard(db));

  app.post('/api/projects', async (req, reply) => {
    const input = NewProject.parse(req.body);
    const id = db.transaction(() => {
      const id = createProject(db, input);
      attachPictures(db, id, input.pictures ?? []);
      if (kick) queueFill(db, id);
      return id;
    })();
    kick?.();
    return reply.code(201).send({ id, board: readBoard(db) });
  });

  /** A change to the project or step in the address, answered with the board. */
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
  change('POST', '/api/projects/:id/restore', (id) => {
    restoreProject(db, id);
    kick?.();
  });
  change('POST', '/api/projects/:id/fill', (id) => {
    askFill(db, id, !!kick);
    kick?.();
  });
  change('POST', '/api/projects/:id/retry', (id) => {
    if (kick) retry(db, id);
    kick?.();
  });

  change('POST', '/api/projects/:id/steps', (id, body) => addStep(db, id, NewStep.parse(body).text));
  change('PATCH', '/api/steps/:id', (id, body) => patchStep(db, id, StepPatch.parse(body)));
  change('POST', '/api/steps/:id/move', (id, body) => moveStep(db, id, Move.parse(body).number));
  change('DELETE', '/api/steps/:id', (id) => setStepDeleted(db, id, true));
  change('POST', '/api/steps/:id/restore', (id) => setStepDeleted(db, id, false));

  change('POST', '/api/projects/:id/comments', (id, body) => {
    const { author, text } = NewComment.parse(body);
    addComment(db, id, author, text);
  });
  change('POST', '/api/projects/:id/read', (id, body) => {
    const { person, last } = MarkRead.parse(body);
    markRead(db, id, person, last);
  });
  change('PATCH', '/api/comments/:id', (id, body) => {
    const { author, text } = NewComment.parse(body);
    editComment(db, id, author, text);
  });
  change('DELETE', '/api/comments/:id', (id, body) => setCommentDeleted(db, id, ByPerson.parse(body).author, true));
  change('POST', '/api/comments/:id/restore', (id, body) => setCommentDeleted(db, id, ByPerson.parse(body).author, false));
}
