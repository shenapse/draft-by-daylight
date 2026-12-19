// Saving what is in the editor as a room template: the template editor's submit, and "Save as
// template" while setting up a new room.
import { useEffect, useState } from 'react';
import { localIsoDate, templateRoomTitle } from '@pb/core';
import { Checkbox } from '../components/ui';
import { useI18n } from '../i18n';
import { useEditor } from './context';
import { templateFromState } from './model';
import { SaveDialog } from './SaveDialog';
import { getTemplate, saveTemplate, templateNameExists, type SavedTemplate } from './storage';

/** The title a room created today would get. `fallback` stands in for a blank text. */
export function TitleExample({ text, appendDate, fallback }: { text: string; appendDate: boolean; fallback: string }) {
  const { t } = useI18n();
  const title = templateRoomTitle({ text: text.trim() || fallback, appendDate }, localIsoDate(new Date()));
  return <>{t('editor.template.titleExample', { title })}</>;
}

export function TemplateSaveDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (entry: SavedTemplate, message: string) => void;
}) {
  const { t } = useI18n();
  const { mode, state, ruleset } = useEditor();
  const own = mode === 'template';
  const [addDate, setAddDate] = useState(true);
  useEffect(() => {
    if (open) setAddDate(true);
  }, [open]);

  const linked = own && state.source ? getTemplate(state.source) : undefined;
  // Renaming a template saved only here updates it instead of leaving the old one behind.
  const localId = linked && !linked.server ? linked.id : undefined;
  const appendDate = own ? (state.template?.appendDate ?? true) : addDate;
  const editor = { seq: state.seq, simple: state.simple };
  const template = (name: string) => templateFromState(state, ruleset, name, appendDate);

  return (
    <SaveDialog
      open={open}
      onClose={onClose}
      kind="template"
      initialName={(own && state.template?.name) || state.config.title.trim()}
      linked={linked}
      content={(name) => ({ kind: 'template', template: template(name), editor })}
      saveLocal={(name) => saveTemplate(template(name), editor, localId)}
      localNameExists={(name) => templateNameExists(name, localId)}
      onSaved={(entry, message) => 'template' in entry && onSaved(entry, message)}
      extra={
        own
          ? undefined
          : (name) => (
              <div className="grid gap-1">
                <Checkbox label={t('editor.template.appendDate')} checked={addDate} onChange={setAddDate} />
                <p className="text-xs text-muted">
                  <TitleExample text={state.config.title} appendDate={addDate} fallback={name || t('editor.template.name')} />
                </p>
              </div>
            )
      }
    />
  );
}
