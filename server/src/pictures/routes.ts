import fs from 'node:fs';
import { AddPicture, Move, PictureLink } from '@house/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AppError, readBoard } from '../board/projects.js';
import type { DB } from '../db/index.js';
import { PictureError } from './convert.js';
import { fetchPicture, type FetchOptions, LinkError } from './fetch.js';
import { attachPictures, movePicture, type PictureStore, setPictureDeleted, SIZES } from './store.js';

const MAX_UPLOAD = 50 * 1024 * 1024;
const Id = z.object({ id: z.coerce.number().int().positive() });
const File = z.object({ key: z.string().regex(/^[0-9a-f]{24}$/), size: z.enum(SIZES) });

export async function pictureRoutes(app: FastifyInstance, db: DB, store: PictureStore, fetchOptions: FetchOptions = {}): Promise<void> {
  // Its own scope, so only the upload accepts any kind of file.
  await app.register(async (upload) => {
    upload.addContentTypeParser('*', { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body));
    upload.post('/api/pictures', { bodyLimit: MAX_UPLOAD }, async (req, reply) => {
      if (!Buffer.isBuffer(req.body) || !req.body.length) throw new AppError(422, 'not_a_picture');
      try {
        return await reply.code(201).send(await store.add(req.body, null));
      } catch (e) {
        if (!(e instanceof PictureError)) throw e;
        req.log.info({ reason: e.message }, 'picture refused');
        throw new AppError(422, 'not_a_picture');
      }
    });
  });

  app.post('/api/pictures/link', async (req, reply) => {
    const { url } = PictureLink.parse(req.body);
    try {
      return await reply.code(201).send(await store.add(await fetchPicture(url, fetchOptions), url));
    } catch (e) {
      if (!(e instanceof LinkError || e instanceof PictureError)) throw e;
      req.log.info({ reason: e.message }, 'link refused');
      throw new AppError(422, 'link_refused');
    }
  });

  app.get('/api/pictures/:key/:size', async (req, reply) => {
    const { key, size } = File.parse(req.params);
    const file = store.file(key, size);
    if (!fs.existsSync(file)) throw new AppError(404, 'not_found');
    // A key never gets another picture.
    return reply
      .type('image/webp')
      .header('Cache-Control', 'private, max-age=31536000, immutable')
      .header('X-Content-Type-Options', 'nosniff')
      .send(fs.createReadStream(file));
  });

  app.post('/api/projects/:id/pictures', async (req) => {
    attachPictures(db, Id.parse(req.params).id, [AddPicture.parse(req.body).key]);
    return { board: readBoard(db) };
  });
  app.post('/api/project-pictures/:id/move', async (req) => {
    movePicture(db, Id.parse(req.params).id, Move.parse(req.body).number);
    return { board: readBoard(db) };
  });
  app.delete('/api/project-pictures/:id', async (req) => {
    setPictureDeleted(db, Id.parse(req.params).id, true);
    return { board: readBoard(db) };
  });
  app.post('/api/project-pictures/:id/restore', async (req) => {
    setPictureDeleted(db, Id.parse(req.params).id, false);
    return { board: readBoard(db) };
  });
}
