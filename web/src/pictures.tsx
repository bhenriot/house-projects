// Getting pictures: from the camera, the photo library, a file or a link.
import { PictureLink, type StagedPicture } from '@house/shared';
import { useState } from 'react';
import { ApiError, api, blockedOffline, keepOpen, toast } from './store';
import { Icon, isTouch, Sheet, SheetRow } from './ui';

export const pictureUrl = (key: string, size: 'card' | 'full') => `/api/pictures/${key}/${size}`;

/** Sends a file. Answers null, after saying so, when it didn't work. */
export async function sendPicture(file: Blob): Promise<StagedPicture | null> {
  const sent = keepOpen();
  try {
    return await api<StagedPicture>('POST', '/api/pictures', file, 120_000);
  } catch (e) {
    const unusable = e instanceof ApiError && e.status < 500;
    toast(unusable ? 'That picture didn’t work. Try another one.' : 'That didn’t save. Try again.');
    return null;
  } finally {
    sent();
  }
}

/** The camera (phones only) and the photo library, as real file inputs. */
export function Pickers({ row, onFiles }: { row?: boolean; onFiles: (files: File[]) => void }) {
  const touch = isTouch();
  const picker = (camera: boolean, text: string) => (
    <label className={`${row ? 'opt' : ''} ${camera ? 'cam' : ''}`}>
      <Icon name={camera ? 'camera' : 'photos'} />
      <span>{text}</span>
      <input
        className="vh"
        type="file"
        // iPhones turn their photos into JPEG for "image/*". Elsewhere HEIC files have to be named to be offered.
        accept={touch ? 'image/*' : 'image/*,.heic,.heif'}
        {...(camera ? { capture: 'environment' as const } : { multiple: true })}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (files.length && !blockedOffline()) onFiles(files);
        }}
      />
    </label>
  );
  return (
    <>
      {picker(true, row ? 'Take a photo' : 'Camera')}
      {picker(false, row ? (touch ? 'Choose from your photos' : 'Choose a file') : touch ? 'Photos' : 'Upload')}
    </>
  );
}

const REFUSED = 'That site doesn’t share its pictures. Save the picture on your phone, then add it from your photos.';

export function LinkSheet({ onClose, onPicture }: { onClose: () => void; onPicture: (picture: StagedPicture) => void }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet title="Paste a link" onClose={onClose}>
      <form
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || blockedOffline()) return;
          const url = String(new FormData(e.currentTarget).get('url')).trim();
          if (!PictureLink.safeParse({ url }).success) return setError('That doesn’t look like a link. It should start with https://');
          setError('');
          setBusy(true);
          try {
            onPicture(await api<StagedPicture>('POST', '/api/pictures/link', { url }, 60_000));
          } catch (e) {
            setError(e instanceof ApiError && e.status === 422 ? REFUSED : 'That didn’t save. Try again.');
            setBusy(false);
          }
        }}
      >
        <label className="lb" htmlFor="url" style={{ marginTop: 4 }}>
          Link to a picture or a web page
        </label>
        <input className="box" id="url" name="url" type="url" inputMode="url" placeholder="https://" autoComplete="off" autoFocus />
        <p className="err" role="alert">
          {error}
        </p>
        <button type="submit" className="go" style={{ width: '100%', marginTop: 14 }} disabled={busy}>
          {busy ? 'Getting the picture…' : 'Add picture'}
        </button>
      </form>
    </Sheet>
  );
}

/** Ways to add a picture to a project that exists. */
export function AddPictureSheet({ onClose, onFiles, onPicture }: { onClose: () => void; onFiles: (files: File[]) => void; onPicture: (p: StagedPicture) => void }) {
  const [link, setLink] = useState(false);
  if (link) return <LinkSheet onClose={onClose} onPicture={onPicture} />;
  return (
    <Sheet title="Add a picture" onClose={onClose}>
      <Pickers row onFiles={onFiles} />
      <SheetRow icon="link" onClick={() => setLink(true)}>
        Paste a link
      </SheetRow>
    </Sheet>
  );
}

