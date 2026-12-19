import { useEffect, useState } from 'react';
import { listPools, listRulesets, listTemplates, onSavedChange, type SavedPool, type SavedRuleset, type SavedTemplate } from './storage';

function useSaved<T>(read: () => T[]): T[] {
  const [list, setList] = useState(read);
  useEffect(() => onSavedChange(() => setList(read())), [read]);
  return list;
}

export const useSavedRulesets = (): SavedRuleset[] => useSaved(listRulesets);
export const useSavedPools = (): SavedPool[] => useSaved(listPools);
export const useSavedTemplates = (): SavedTemplate[] => useSaved(listTemplates);
