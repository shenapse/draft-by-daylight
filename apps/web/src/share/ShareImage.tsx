// "Share as image": a dialog that draws the result as a PNG when asked, previews it, and downloads it
// or hands it to the device's share menu (phones), so it can go straight to social media.
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, IconDownload, Segmented, downloadBlob, fileSlug } from '../components/ui';
import { useI18n } from '../i18n';
import { sideText } from '../room/describe';
import { renderResultImage, type ResultImageInput, type ResultImageMode } from './resultImage';

type Rendered = { blob: Blob; url: string };

function fileName(title: string, mode: ResultImageMode): string {
  return `${fileSlug(title, 'draft')}.${mode === 'summary' ? 'result' : 'result-log'}.png`;
}

/** Whether this browser can hand image files to the share menu (most phones). */
function canShareFiles(): boolean {
  try {
    return !!navigator.canShare?.({ files: [new File([], 'x.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}

/**
 * `input.d` must not include participant names (other than as side names), and `input` must be a
 * finished draft: a drawn image is kept for as long as the button is shown.
 *
 * Nothing is drawn or loaded until the viewer presses "Create image", once for each mode and
 * language. Sharing uses the drawn image, so the share menu opens within the click that asks for it.
 */
export function ShareImageButton({
  input,
  size = 'sm',
  variant,
}: {
  input: ResultImageInput;
  size?: 'sm' | 'md';
  /** Filled where sharing the image is the main thing to do. */
  variant?: 'primary';
}) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ResultImageMode>('summary');
  /** Images drawn so far, by `key`. */
  const [images, setImages] = useState<Readonly<Record<string, Rendered>>>({});
  /** The `key` being drawn. */
  const [drawing, setDrawing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canShare] = useState(canShareFiles);
  const key = `${mode}:${lang}`;
  const ready = images[key] ?? null;
  const busy = drawing === key;

  // Release the previews when the button goes away.
  const urls = useRef<string[]>([]);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      urls.current.forEach((u) => URL.revokeObjectURL(u));
      urls.current = [];
    };
  }, []);

  const create = async () => {
    setError(null);
    setDrawing(key);
    try {
      const blob = await renderResultImage(input, mode);
      if (!mounted.current) return;
      const url = URL.createObjectURL(blob);
      urls.current.push(url);
      setImages((prev) => ({ ...prev, [key]: { blob, url } }));
    } catch (e) {
      console.error(e);
      setError(t('result.image.failed'));
    } finally {
      setDrawing((k) => (k === key ? null : k));
    }
  };

  const name = fileName(input.title, mode);

  const share = async () => {
    if (!ready) return;
    const file = new File([ready.blob], name, { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: input.title, ...(input.url ? { text: input.url } : {}) });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(t('result.image.shareFailed'));
    }
  };

  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)} data-testid="share-image">
        {t('result.image.button')}
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('result.image.title')}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>{t('result.image.close')}</Button>
            {canShare && (
              <Button disabled={!ready} onClick={() => void share()}>
                {t('result.image.share')}
              </Button>
            )}
            {ready ? (
              <Button variant="primary" onClick={() => downloadBlob(name, ready.blob)} data-testid="share-image-download">
                <IconDownload className="size-3.5" />
                {t('result.image.download')}
              </Button>
            ) : (
              <Button variant="primary" disabled={busy} onClick={() => void create()} data-testid="share-image-create">
                {t('result.image.create')}
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <Segmented
            label={t('result.image.mode')}
            value={mode}
            onChange={(m) => {
              setMode(m);
              setError(null);
            }}
            options={[
              { value: 'summary', label: t('result.image.summary') },
              { value: 'detailed', label: t('result.image.detailed') },
            ]}
          />
          <div className="flex max-h-[55vh] min-h-40 items-start justify-center overflow-auto rounded-md border border-border bg-bg">
            {ready ? (
              <img src={ready.url} alt={t('result.image.alt')} className="w-full" data-testid="share-image-preview" />
            ) : (
              <p className="self-center p-4 text-center text-muted" role="status">
                {error ?? t(busy ? 'result.image.rendering' : 'result.image.empty')}
              </p>
            )}
          </div>
          {ready && error && <p className="text-ban">{error}</p>}
          <p className="text-xs text-faint">{sideText(input.d, 'result.image.hint')}</p>
        </div>
      </Dialog>
    </>
  );
}
