import { useMemo, useState } from 'react';
import { localName, mapsOf, matchesSearch, sortByLocalName, withMaps, type KillerMaps, type KillerPool, type RosterMap } from '@pb/core';
import { MapFilter } from '../../components/MapFilter';
import { GuideLink } from '../../components/GuideLink';
import {
  Button,
  Dialog,
  Field,
  FileButton,
  IconCheck,
  IconDownload,
  IconSave,
  IconSearch,
  IconTrash,
  IconUpload,
  Notice,
  Portrait,
  Section,
  Select,
  TextInput,
  cx,
  downloadText,
  fileSlug,
} from '../../components/ui';
import { translateError, useI18n } from '../../i18n';
import { roster, rosterIndex } from '../../lib/roster';
import { sectionAnchor, useEditor } from '../context';
import { ApiError, api } from '../../lib/api';
import { SaveDialog } from '../SaveDialog';
import { deletePool, forgetServerItem, parseImport, poolFileJson, poolNameExists, rememberServerDoc, savePool } from '../storage';
import { useSavedPools } from '../useSaved';

export function PoolSection() {
  const { t, lang } = useI18n();
  const { state, updateRuleset } = useEditor();
  const { pool, killerMaps } = state.ruleset;
  const inPool = useMemo(() => new Set(pool), [pool]);
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error' | 'warn'; text: string; undo?: { pool: string[]; killerMaps: KillerMaps } } | null>(null);

  const sorted = useMemo(() => sortByLocalName(roster.killers, lang), [lang]);
  const shown = useMemo(() => sorted.filter((k) => matchesSearch(k, query)), [sorted, query]);
  const filtering = query.trim() !== '';
  const unknown = pool.filter((id) => !rosterIndex.killer(id));

  const setPool = (next: string[]) => updateRuleset((r) => ({ ...r, pool: next }));
  const toggle = (id: string) => setPool(inPool.has(id) ? pool.filter((x) => x !== id) : [...pool, id]);
  const selectShown = () => setPool([...pool, ...shown.map((k) => k.id).filter((id) => !inPool.has(id))]);
  const deselectShown = () => {
    const drop = new Set(shown.map((k) => k.id));
    setPool(pool.filter((id) => !drop.has(id)));
  };

  const applyPool = (p: KillerPool, label: string) => {
    const prev = { pool, killerMaps };
    updateRuleset((r) => ({ ...r, pool: [...new Set(p.killers)], killerMaps: p.killerMaps ? { ...p.killerMaps } : r.killerMaps }));
    setNotice({ tone: 'ok', text: t('editor.pool.loaded', { name: label }), undo: prev });
  };

  return (
    <Section
      id={sectionAnchor('pool')}
      title={t('editor.sec.pool')}
      description={<>{t('editor.pool.desc')} <GuideLink to="pool">{t('guide.link.pool')}</GuideLink></>}
      status={
        <span className="rounded bg-surface-3 px-1.5 py-0.5 text-xs font-medium text-muted tabular-nums">
          {t('editor.pool.count', { n: pool.length, total: roster.killers.length })}
        </span>
      }
    >
      <SavedPoolsBar onLoad={applyPool} onNotice={setNotice} />

      {notice && (
        <Notice tone={notice.tone} className="mb-3">
          <span className="mr-2">{notice.text}</span>
          {notice.undo && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const u = notice.undo!;
                updateRuleset((r) => ({ ...r, pool: u.pool, killerMaps: u.killerMaps }));
                setNotice(null);
              }}
            >
              {t('editor.undo')}
            </Button>
          )}
        </Notice>
      )}

      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Field label={t('editor.pool.search')} className="min-w-48 flex-1">
          {({ id }) => (
            <div className="relative">
              <IconSearch className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-faint" />
              <TextInput
                id={id}
                type="search"
                value={query}
                placeholder={t('editor.pool.searchPh')}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-8"
              />
            </div>
          )}
        </Field>
        <div className="flex flex-wrap gap-1.5">
          <Button size="md" onClick={selectShown} disabled={shown.every((k) => inPool.has(k.id))}>
            {filtering ? t('editor.pool.selectShown', { n: shown.length }) : t('editor.pool.selectAll')}
          </Button>
          <Button size="md" onClick={deselectShown} disabled={!shown.some((k) => inPool.has(k.id))}>
            {filtering ? t('editor.pool.deselectShown', { n: shown.length }) : t('editor.pool.deselectAll')}
          </Button>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">{t('editor.pool.noMatch')}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5">
          {shown.map((k) => {
            const on = inPool.has(k.id);
            const name = localName(k, lang);
            const maps = mapsOf(killerMaps, k.id).flatMap((id) => rosterIndex.map(id) ?? []).map((m) => localName(m, lang));
            return (
              <li key={k.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(k.id)}
                  title={maps.length ? `${name} · ${maps.join(', ')}` : name}
                  className={cx(
                    'relative flex h-full w-full flex-col items-center gap-1 rounded-md border p-1.5 text-center transition-colors',
                    on ? 'border-fg/60 bg-surface-2' : 'border-border bg-bg text-muted hover:border-border-strong',
                  )}
                >
                  <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-12" dimmed={!on} />
                  <span className={cx('line-clamp-2 text-[11px] leading-tight', on ? 'text-fg' : 'text-muted line-through decoration-faint')}>{name}</span>
                  <span
                    aria-hidden="true"
                    className={cx(
                      'absolute top-1 right-1 flex size-4 items-center justify-center rounded-full border',
                      on ? 'border-pick bg-pick text-bg' : 'border-border-strong bg-bg',
                    )}
                  >
                    {on && <IconCheck className="size-3" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {unknown.length > 0 && (
        <Notice tone="error" className="mt-3">
          <p>{t('editor.pool.unknown', { list: unknown.join(', ') })}</p>
          <Button size="sm" className="mt-1.5" onClick={() => setPool(pool.filter((id) => rosterIndex.killer(id)))}>
            {t('editor.pool.removeUnknown')}
          </Button>
        </Notice>
      )}

      <MapsPerKiller />
    </Section>
  );
}

// ----------------------------------------------------------------------------- saved pools

function SavedPoolsBar({
  onLoad,
  onNotice,
}: {
  onLoad: (p: KillerPool, label: string) => void;
  onNotice: (n: { tone: 'ok' | 'error' | 'warn'; text: string } | null) => void;
}) {
  const { t, lang } = useI18n();
  const { state } = useEditor();
  const saved = useSavedPools();
  const [selected, setSelected] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const current = saved.find((p) => p.id === selected);

  const currentPool = (n: string): KillerPool => {
    const inPool = new Set(state.ruleset.pool);
    const maps = Object.fromEntries(Object.entries(state.ruleset.killerMaps).filter(([k]) => inPool.has(k)));
    return { kind: 'killerPool', schemaVersion: 1, name: n, killers: [...state.ruleset.pool], ...(Object.keys(maps).length ? { killerMaps: maps } : {}) };
  };

  /** Server-saved pools are loaded fresh; the copy kept in this browser is the fallback. */
  const load = async () => {
    if (!current) return;
    if (!current.server) return onLoad(current.pool, current.name);
    setLoading(true);
    try {
      const doc = await api.getSaved(current.server.id, current.server.token);
      rememberServerDoc(doc, current.server.token);
      if (doc.content.kind === 'pool') onLoad(doc.content.pool, doc.content.pool.name);
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'unknown';
      onLoad(current.pool, current.name);
      onNotice({ tone: 'warn', text: t('saved.serverFallback', { reason: translateError(lang, code) }) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-3 flex flex-wrap items-end gap-1.5 rounded-md border border-border bg-bg/40 p-2">
      <Field label={t('editor.pool.saved')} className="min-w-40 flex-1">
        {({ id }) => (
          <Select id={id} value={selected} onChange={(e) => setSelected(e.target.value)} disabled={saved.length === 0}>
            <option value="">{saved.length ? t('editor.pool.savedPick') : t('editor.pool.savedNone')}</option>
            {saved.map((p) => (
              <option key={p.id} value={p.id}>
                {t(p.server ? 'saved.poolOptionServer' : 'editor.pool.savedItem', { name: p.name, n: p.pool.killers.length })}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Button disabled={!current || loading} onClick={() => void load()}>
        {t('editor.pool.load')}
      </Button>
      <Button
        variant="ghost"
        disabled={!current}
        aria-label={current ? t(current.server ? 'saved.forgetNamed' : 'editor.pool.deleteNamed', { name: current.name }) : t('editor.delete')}
        title={current?.server ? t('saved.forgetHint') : undefined}
        onClick={() => {
          if (!current) return;
          if (current.server) forgetServerItem(current.server.id);
          else deletePool(current.id);
          setSelected('');
          onNotice({ tone: 'ok', text: t(current.server ? 'saved.forgotten' : 'editor.pool.deleted', { name: current.name }) });
        }}
      >
        <IconTrash />
        <span className="sr-only sm:not-sr-only">{t(current?.server ? 'saved.forget' : 'editor.delete')}</span>
      </Button>
      <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden="true" />
      <Button onClick={() => setSaving(true)}>
        <IconSave />
        {t('editor.pool.save')}
      </Button>
      <Button
        onClick={() => {
          const p = currentPool(current?.name ?? t('editor.pool.defaultName'));
          downloadText(`${fileSlug(p.name, 'killer-pool')}.pool.json`, poolFileJson(p));
        }}
        disabled={state.ruleset.pool.length === 0}
      >
        <IconDownload />
        {t('editor.export')}
      </Button>
      <FileButton
        onText={(text, file) => {
          const r = parseImport(text);
          if (r.kind === 'pool') onLoad(r.pool, r.pool.name || file);
          else if (r.kind === 'ruleset' || r.kind === 'template') {
            const { name, pool, killerMaps } = r.kind === 'ruleset' ? r.ruleset : r.template.ruleset;
            onLoad({ kind: 'killerPool', schemaVersion: 1, name, killers: pool, killerMaps }, name || file);
          } else onNotice({ tone: 'error', text: t(r.reason === 'json' ? 'editor.import.notJson' : 'editor.import.badFormat') });
        }}
      >
        <IconUpload />
        {t('editor.import')}
      </FileButton>

      <SaveDialog
        open={saving}
        onClose={() => setSaving(false)}
        kind="pool"
        initialName={current?.name ?? ''}
        linked={current?.server ? current : undefined}
        content={(name) => ({ kind: 'pool', pool: currentPool(name) })}
        saveLocal={(name) => savePool(currentPool(name))}
        localNameExists={poolNameExists}
        onSaved={(entry, text) => {
          setSelected(entry.id);
          onNotice({ tone: 'ok', text });
        }}
      />
    </div>
  );
}

// ----------------------------------------------------------------------------- maps

function MapsPerKiller() {
  const { t, lang } = useI18n();
  const { state, updateRuleset } = useEditor();
  const { pool, killerMaps } = state.ruleset;
  const killers = useMemo(
    () => sortByLocalName(pool.map((id) => rosterIndex.killer(id)).filter((k) => k !== undefined), lang),
    [pool, lang],
  );
  const assigned = killers.filter((k) => mapsOf(killerMaps, k.id).length > 0).length;
  const setMaps = (killer: string, f: (maps: string[]) => string[]) =>
    updateRuleset((r) => ({ ...r, killerMaps: withMaps(r.killerMaps, killer, f(mapsOf(r.killerMaps, killer))) }));

  return (
    <details className="group mt-4 rounded-md border border-border" open={assigned > 0 ? true : undefined}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium select-none">
        <span>
          {t('editor.maps.title')}
          <span className="ml-2 text-xs font-normal text-muted">{t('editor.maps.count', { n: assigned, total: killers.length })}</span>
        </span>
        <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="border-t border-border p-3">
        <p className="mb-2 text-xs text-muted">{t('editor.maps.desc')}</p>
        {killers.length === 0 ? (
          <p className="text-sm text-muted">{t('editor.maps.empty')}</p>
        ) : (
          <>
            <ul className="grid gap-x-4 gap-y-1.5 md:grid-cols-2">
              {killers.map((k) => {
                const maps = mapsOf(killerMaps, k.id);
                return (
                  <li key={k.id} className="flex items-start gap-2" data-testid={`maps-${k.id}`}>
                    <Portrait src={k.icon ?? k.portrait} name={k.name} className="size-7" />
                    <label htmlFor={`map-${k.id}`} className="w-28 shrink-0 truncate pt-1 text-sm" title={localName(k, lang)}>
                      {localName(k, lang)}
                    </label>
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      {maps.length > 0 && (
                        <ul className="flex flex-wrap gap-1">
                          {maps.map((id) => {
                            const m = rosterIndex.map(id);
                            const name = m ? localName(m, lang) : t('editor.maps.unknown', { id });
                            return (
                              <li
                                key={id}
                                className={cx('inline-flex max-w-full items-center gap-0.5 rounded border bg-surface-2 pl-1.5 text-xs', m ? 'border-border' : 'border-ban/60 text-ban')}
                              >
                                <span className="truncate">{name}</span>
                                <button
                                  type="button"
                                  aria-label={t('editor.maps.remove', { map: name, killer: localName(k, lang) })}
                                  onClick={() => setMaps(k.id, (xs) => xs.filter((x) => x !== id))}
                                  className="flex size-6 shrink-0 items-center justify-center rounded text-muted hover:text-fg"
                                >
                                  ✕
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      <MapSelect id={`map-${k.id}`} killer={localName(k, lang)} taken={maps} onAdd={(m) => setMaps(k.id, (xs) => [...xs, m])} />
                    </div>
                  </li>
                );
              })}
            </ul>
            {assigned > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                onClick={() => updateRuleset((r) => ({ ...r, killerMaps: {} }))}
              >
                {t('editor.maps.clear')}
              </Button>
            )}
          </>
        )}
      </div>
    </details>
  );
}

/** Adds a map to a killer: the maps it does not have yet, grouped by realm (localized, sorted). */
function MapSelect({ id, killer, taken, onAdd }: { id: string; killer: string; taken: readonly string[]; onAdd: (mapId: string) => void }) {
  const { t, lang } = useI18n();
  const groups = useMemo(() => {
    const byRealm = new Map<string, RosterMap[]>();
    for (const m of roster.maps) byRealm.set(m.realm, [...(byRealm.get(m.realm) ?? []), m]);
    const realms = sortByLocalName(roster.realms.filter((r) => byRealm.has(r.id)), lang);
    const out = realms.map((r) => ({ id: r.id, name: localName(r, lang), maps: sortByLocalName(byRealm.get(r.id)!, lang) }));
    const orphans = roster.maps.filter((m) => !rosterIndex.realm(m.realm));
    if (orphans.length) out.push({ id: '', name: t('maps.otherRealm'), maps: sortByLocalName(orphans, lang) });
    return out;
  }, [lang, t]);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button id={id} size="sm" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <IconSearch className="size-4" />
        {t('editor.maps.add')}
      </Button>
      <Dialog open={open} title={killer} onClose={() => setOpen(false)}
        footer={<Button onClick={() => setOpen(false)}>{t('btn.close')}</Button>}>
        <MapFilter ids={roster.maps.map((m) => m.id)} index={rosterIndex}>
          {(visible) => (
            <div className="mt-3 h-[45dvh] overflow-y-auto">
              {groups.map((g) => {
                const maps = g.maps.filter((m) => visible.includes(m.id));
                return maps.length > 0 && (
                  <div key={g.id}>
                    <h3 className="sticky top-0 bg-surface-2 px-2 py-1 text-xs font-semibold text-muted">{g.name}</h3>
                    {maps.map((m) => (
                      <button key={m.id} type="button" disabled={taken.includes(m.id)}
                        onClick={() => { onAdd(m.id); setOpen(false); }}
                        className="flex w-full items-center justify-between px-2 py-2 text-left text-sm enabled:hover:bg-surface-3 disabled:text-faint">
                        {localName(m, lang)}
                        {taken.includes(m.id) && <IconCheck className="size-4" />}
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </MapFilter>
      </Dialog>
    </>
  );
}
