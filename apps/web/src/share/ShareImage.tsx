// "Share as image": a dialog that draws the result as a PNG, previews it as the viewer chooses what
// it shows, and downloads it or hands it to the device's share menu (phones), so it can go straight to social media.
import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, IconDownload, downloadBlob, fileSlug } from '../components/ui';
import { useI18n, type MessageKey } from '../i18n';
import { sideText } from '../room/describe';
import {
  RESULT_IMAGE_ITEMS,
  availableImageItems,
  renderResultImage,
  type ResultImageInput,
  type ResultImageItem,
  type ResultImageItems,
} from './resultImage';

type Rendered = { blob: Blob; url: string };

const ITEM_LABELS: Record<ResultImageItem, MessageKey> = {
  timeline: 'result.image.timeline',
  pool: 'room.pool.label',
  log: 'result.image.log',
  date: 'result.image.item.date',
  map: 'result.image.item.map',
  side: 'result.image.item.side',
  link: 'result.image.item.link',
};

/** The choice of items is kept per browser. Everything but the log and the link shows until the viewer chooses. */
const ITEMS_KEY = 'pb.imageItems';
const DEFAULT_ITEMS: ResultImageItems = { timeline: true, pool: true, log: false, date: true, map: true, side: true, link: false };

function loadItems(): ResultImageItems {
  try {
    const saved = JSON.parse(localStorage.getItem(ITEMS_KEY) ?? '{}') as Partial<Record<ResultImageItem, unknown>> | null;
    const pick = (i: ResultImageItem) => (typeof saved?.[i] === 'boolean' ? saved[i] : DEFAULT_ITEMS[i]);
    return Object.fromEntries(RESULT_IMAGE_ITEMS.map((i) => [i, pick(i)])) as Record<ResultImageItem, boolean>;
  } catch {
    return DEFAULT_ITEMS;
  }
}

function saveItems(items: ResultImageItems) {
  try {
    localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
  } catch {
    // Not kept; the choice still applies here.
  }
}

function fileName(title: string, items: ResultImageItems): string {
  return `${fileSlug(title, 'draft')}.${items.log ? 'result-log' : 'result'}.png`;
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
 * Nothing is drawn or loaded until the viewer opens the dialog, then once for each choice of items
 * and language. Sharing uses the drawn image, so the share menu opens within the click that asks for it.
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
  const [items, setItems] = useState(loadItems);
  /** Images drawn so far, by `key`. */
  const [images, setImages] = useState<Readonly<Record<string, Rendered>>>({});
  const [error, setError] = useState<'failed' | 'shareFailed' | null>(null);
  /** Raised to draw again after a failure. */
  const [attempt, setAttempt] = useState(0);
  const [canShare] = useState(canShareFiles);
  const available = availableImageItems(input);
  const key = `${available.filter((i) => items[i]).join()}:${lang}`;
  const ready = images[key] ?? null;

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

  const show = () => {
    // Another button on the page may have changed the choice since.
    setItems(loadItems());
    setOpen(true);
  };

  const setItem = (item: ResultImageItem, on: boolean) => {
    const next = { ...items, [item]: on };
    setItems(next);
    saveItems(next);
    setError(null);
  };

  // Draw what is chosen as soon as the dialog opens, and again after each change. An image that is
  // no longer wanted when it is done is still kept, for when the viewer goes back to that choice.
  useEffect(() => {
    if (!open || ready) return;
    let current = true;
    setError(null);
    renderResultImage(input, items)
      .then((blob) => {
        if (!mounted.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        setImages((prev) => ({ ...prev, [key]: { blob, url } }));
      })
      .catch((e: unknown) => {
        console.error(e);
        if (current) setError('failed');
      });
    return () => {
      current = false;
    };
    // `key` stands for the items and the language; the finished draft itself does not change.
  }, [open, key, attempt]);

  // Until the next image is done, the one before it stays in view.
  const lastShown = useRef<Rendered | null>(null);
  useEffect(() => {
    if (ready) lastShown.current = ready;
  }, [ready]);
  const shown = ready ?? lastShown.current;

  const name = fileName(input.title, items);

  const share = async () => {
    if (!ready) return;
    const file = new File([ready.blob], name, { type: 'image/png' });
    try {
      await navigator.share({ files: [file], title: input.title, ...(input.url ? { text: input.url } : {}) });
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError('shareFailed');
    }
  };

  return (
    <>
      <Button size={size} variant={variant} onClick={show} data-testid="share-image">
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
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-muted">{t('result.image.items')}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {available.map((i) => (
                <Checkbox key={i} label={t(ITEM_LABELS[i])} checked={items[i]} onChange={(on) => setItem(i, on)} />
              ))}
            </div>
          </fieldset>
          <div className="flex max-h-[55vh] min-h-40 items-start justify-center overflow-auto rounded-md border border-border bg-bg">
            {error === 'failed' ? (
              <div className="space-y-2 self-center p-4 text-center">
                <p className="text-ban" role="alert">
                  {t('result.image.failed')}
                </p>
                <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>
                  {t('result.image.retry')}
                </Button>
              </div>
            ) : shown ? (
              <img
                src={shown.url}
                alt={t('result.image.alt')}
                aria-busy={!ready}
                className={`w-full transition-opacity ${ready ? '' : 'opacity-50'}`}
                data-testid="share-image-preview"
              />
            ) : (
              <p className="self-center p-4 text-center text-muted" role="status">
                {t('result.image.rendering')}
              </p>
            )}
          </div>
          {error === 'shareFailed' && <p className="text-ban">{t('result.image.shareFailed')}</p>}
          <p className="text-xs text-faint">{sideText(input.d, 'result.image.hint')}</p>
        </div>
      </Dialog>
    </>
  );
}
