import { useState, type ReactNode } from 'react';
import { localName, matchesSearch, sortByLocalName, type RosterIndex, type RosterRealm } from '@pb/core';
import { useI18n } from '../i18n';
import { Select, TextInput } from './ui';

export function MapFilter({ ids, index, children }: {
  ids: readonly string[];
  index: RosterIndex;
  children: (visible: string[]) => ReactNode;
}) {
  const { t, lang } = useI18n();
  const [query, setQuery] = useState('');
  const [realm, setRealm] = useState('');
  const realms = new Map<string, RosterRealm>();
  const other = { id: 'other-realm', name: t('maps.otherRealm') };
  const visible = ids.filter((id) => {
    const map = index.map(id);
    const group = (map && index.realm(map.realm)) ?? other;
    realms.set(group.id, group);
    return (!realm || realm === group.id) &&
      (matchesSearch(map ?? { name: id }, query) || matchesSearch(group, query));
  });

  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <TextInput type="search" aria-label={t('maps.search')} placeholder={t('maps.search')}
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label={t('maps.realm')} value={realm} onChange={(e) => setRealm(e.target.value)}>
          <option value="">{t('maps.allRealms')}</option>
          {sortByLocalName([...realms.values()], lang).map((r) => (
            <option key={r.id} value={r.id}>{localName(r, lang)}</option>
          ))}
        </Select>
      </div>
      {visible.length ? children(visible) : (
        <p role="status" className="py-4 text-center text-sm text-muted">{t('maps.noMatch')}</p>
      )}
    </>
  );
}
