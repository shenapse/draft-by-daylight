// "Share as image": a dialog that draws the result as a PNG, previews it, and downloads it or hands
// it to the device's share menu (phones), so it can go straight to social media.
import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, IconDownload, Segmented, downloadBlob, fileSlug } from '../components/ui';
import { useI18n } from '../i18n';
import { sideText } from '../room/describe';
import { renderResultImage, type ResultImageInput, type ResultImageMode } from './resultImage';

type Rendered = { mode: ResultImageMode; lang: string; blob: Blob; url: string };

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
 * `input.d` must not include participant names (other than as side names). The image is drawn when the dialog opens and again
 * when the mode or the language changes; sharing uses the drawn image, so the share menu opens
 * within the click that asks for it.
 */
export function ShareImageButton({ input, size = 'sm' }: { input: ResultImageInput; size?: 'sm' | 'md' }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ResultImageMode>('summary');
  const [img, setImg] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [canShare] = useState(canShareFiles);
  const latest = useRef(input);
  latest.current = input;

  useEffect(() => {
    if (!open) return;
    let off = false;
    setError(null);
    renderResultImage(latest.current, mode).then(
      (blob) => {
        if (off) return;
        setImg((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { mode, lang, blob, url: URL.createObjectURL(blob) };
        });
      },
      (e: unknown) => {
        console.error(e);
        if (!off) setError(t('result.image.failed'));
      },
    );
    return () => {
      off = true;
    };
  }, [open, mode, lang, t]);

  // Release the last preview when the button goes away.
  const last = useRef<Rendered | null>(null);
  last.current = img;
  useEffect(() => () => void (last.current && URL.revokeObjectURL(last.current.url)), []);

  const ready = img && img.mode === mode && img.lang === lang ? img : null;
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
      <Button size={size} onClick={() => setOpen(true)} data-testid="share-image">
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
            <Button variant="primary" disabled={!ready} onClick={() => ready && downloadBlob(name, ready.blob)} data-testid="share-image-download">
              <IconDownload className="size-3.5" />
              {t('result.image.download')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Segmented
            label={t('result.image.mode')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'summary', label: t('result.image.summary') },
              { value: 'detailed', label: t('result.image.detailed') },
            ]}
          />
          <div className="flex max-h-[55vh] min-h-40 items-start justify-center overflow-auto rounded-md border border-border bg-bg">
            {ready ? (
              <img src={ready.url} alt={t('result.image.alt')} className="w-full" data-testid="share-image-preview" />
            ) : (
              <p className="self-center p-4 text-muted">{error ?? t('result.image.rendering')}</p>
            )}
          </div>
          {ready && error && <p className="text-ban">{error}</p>}
          <p className="text-xs text-faint">{sideText(input.d, 'result.image.hint')}</p>
        </div>
      </Dialog>
    </>
  );
}
