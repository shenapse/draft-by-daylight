import { useState } from 'react';
import { Link } from 'react-router';
import { hasErrors, type Ruleset } from '@pb/core';
import { Button, Dialog, FileButton, IconDownload, IconPlus, IconTrash, IconUpload, Notice, downloadText, fileSlug } from '../components/ui';
import { NEW_ROOM_DRAFT_KEY, clearDraft, detectSimple, loadDraft, safeValidate } from '../editor/model';
import {
  deletePool,
  deleteRuleset,
  listPools,
  listRulesets,
  parseImport,
  poolFileJson,
  rulesetFileJson,
  savePool,
  saveRuleset,
} from '../editor/storage';
import { useSavedPools, useSavedRulesets } from '../editor/useSaved';
import { useI18n } from '../i18n';
import { PageShell } from './PageShell';

/** `name`, or `name (2)`, `name (3)`… if taken. */
function uniqueName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n++;
  return `${name} (${n})`;
}

export function HomePage() {
  const { t, lang } = useI18n();
  const rulesets = useSavedRulesets();
  const pools = useSavedPools();
  const [hasDraft, setHasDraft] = useState(() => loadDraft(NEW_ROOM_DRAFT_KEY) !== null);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'ruleset' | 'pool'; id: string; name: string } | null>(null);
  const date = (ms: number) => new Date(ms).toLocaleString(lang === 'ja' ? 'ja-JP' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' });

  const summary = (r: Ruleset) => {
    const simple = detectSimple(r);
    return t('home.rulesetSummary', {
      pool: r.pool.length,
      sets: r.setCount,
      seq: t(simple ? 'editor.seq.simple' : 'editor.seq.custom'),
    });
  };

  const onImport = (text: string, file: string) => {
    const r = parseImport(text);
    if (r.kind === 'error') {
      setNotice({ tone: 'error', text: t(r.reason === 'json' ? 'editor.import.notJson' : 'editor.import.badFormat') });
      return;
    }
    if (r.kind === 'ruleset') {
      const name = uniqueName(r.ruleset.name.trim() || file.replace(/\.json$/i, '').slice(0, 80), listRulesets().map((x) => x.name));
      const entry = saveRuleset(name, r.ruleset);
      if (!entry) return setNotice({ tone: 'error', text: t('editor.storageFailed') });
      const v = safeValidate(entry.ruleset);
      const problems = v.ok ? v.value.filter((i) => i.severity === 'error').length : 0;
      setNotice(
        v.ok && hasErrors(v.value)
          ? { tone: 'warn', text: t('home.importedWithErrors', { name, n: problems }) }
          : { tone: 'ok', text: t('home.importedRuleset', { name }) },
      );
    } else {
      const name = uniqueName(r.pool.name.trim() || file.replace(/\.json$/i, '').slice(0, 80), listPools().map((x) => x.name));
      const entry = savePool({ ...r.pool, name });
      setNotice(entry ? { tone: 'ok', text: t('home.importedPool', { name, n: r.pool.killers.length }) } : { tone: 'error', text: t('editor.storageFailed') });
    }
  };

  return (
    <PageShell>
      <section className="py-6 sm:py-10">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{t('app.name')}</h1>
        <p className="mt-2 max-w-2xl text-muted">{t('home.purpose')}</p>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <Link
            to="/new"
            className="inline-flex h-11 items-center gap-2 rounded-md bg-fg px-5 font-medium text-bg hover:bg-white"
          >
            <IconPlus />
            {hasDraft ? t('home.continue') : t('home.newRoom')}
          </Link>
          {hasDraft && (
            <Button
              size="lg"
              variant="ghost"
              onClick={() => {
                clearDraft(NEW_ROOM_DRAFT_KEY);
                setHasDraft(false);
              }}
            >
              {t('home.discardDraft')}
            </Button>
          )}
        </div>
        <ul className="mt-6 grid gap-2 text-sm text-muted sm:grid-cols-3">
          <li className="rounded-md border border-border bg-surface p-3">{t('home.point1')}</li>
          <li className="rounded-md border border-border bg-surface p-3">{t('home.point2')}</li>
          <li className="rounded-md border border-border bg-surface p-3">{t('home.point3')}</li>
        </ul>
      </section>

      <section aria-labelledby="saved-h" className="mt-2">
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="saved-h" className="text-lg font-semibold">
              {t('home.savedTitle')}
            </h2>
            <p className="text-xs text-muted">{t('home.savedDesc')}</p>
          </div>
          <FileButton onText={onImport}>
            <IconUpload />
            {t('home.import')}
          </FileButton>
        </div>
        {notice && (
          <Notice tone={notice.tone} className="mb-3">
            <span role="status">{notice.text}</span>
          </Notice>
        )}

        <h3 className="mt-4 mb-1.5 text-sm font-semibold text-muted">{t('home.rulesets')}</h3>
        {rulesets.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted">{t('home.noRulesets')}</p>
        ) : (
          <ul className="grid gap-1.5">
            {rulesets.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{r.name}</p>
                  <p className="text-xs text-muted">
                    {summary(r.ruleset)} · {t('home.savedAt', { date: date(r.savedAt) })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Link
                    to={`/new?ruleset=${encodeURIComponent(r.id)}`}
                    className="inline-flex h-7 items-center rounded-md border border-border-strong bg-surface-2 px-2 text-xs font-medium hover:bg-surface-3"
                  >
                    {t('home.openInEditor')}
                  </Link>
                  <Button size="sm" onClick={() => downloadText(`${fileSlug(r.name, 'ruleset')}.ruleset.json`, rulesetFileJson(r.ruleset))}>
                    <IconDownload className="size-3.5" />
                    {t('editor.export')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setConfirm({ kind: 'ruleset', id: r.id, name: r.name })}>
                    <IconTrash className="size-3.5" />
                    {t('editor.delete')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}

        <h3 className="mt-5 mb-1.5 text-sm font-semibold text-muted">{t('home.pools')}</h3>
        {pools.length === 0 ? (
          <p className="rounded-md border border-dashed border-border p-4 text-sm text-muted">{t('home.noPools')}</p>
        ) : (
          <ul className="grid gap-1.5">
            {pools.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-surface px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.name}</p>
                  <p className="text-xs text-muted">
                    {t('home.poolSummary', { n: p.pool.killers.length, maps: Object.keys(p.pool.killerMaps ?? {}).length })} ·{' '}
                    {t('home.savedAt', { date: date(p.savedAt) })}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => downloadText(`${fileSlug(p.name, 'killer-pool')}.pool.json`, poolFileJson(p.pool))}>
                    <IconDownload className="size-3.5" />
                    {t('editor.export')}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => setConfirm({ kind: 'pool', id: p.id, name: p.name })}>
                    <IconTrash className="size-3.5" />
                    {t('editor.delete')}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-faint">{t('home.localNote')}</p>
      </section>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={t('home.deleteTitle')}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              {t('btn.cancel')}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm?.kind === 'ruleset') deleteRuleset(confirm.id);
                if (confirm?.kind === 'pool') deletePool(confirm.id);
                setConfirm(null);
              }}
            >
              {t('editor.delete')}
            </Button>
          </>
        }
      >
        {confirm && t('home.deleteBody', { name: confirm.name })}
      </Dialog>
    </PageShell>
  );
}
