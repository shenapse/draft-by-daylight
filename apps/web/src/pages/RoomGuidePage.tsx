// /guide/room, /guide/room/:chapter — how to make a room and what every setting and control does, whatever the room is for.
// The text is in guide/roomContent.ts.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { BUILT_IN_TEMPLATES, planSimpleDraft } from '@pb/core';
import { buttonClass, IconDown, StatusIcon } from '../components/ui';
import { guidePath, ROOM_CHAPTERS, type GuideAnchor, type RoomChapterId } from '../guide/anchors';
import { loadBuilder, storeBuilder, type BuilderState } from '../guide/builderState';
import { DraftFlow } from '../guide/DraftFlow';
import { Bullets, Chapter, GuideLayout, GuideRoute, P, Part, Table, Terms } from '../guide/layout';
import { Rich } from '../guide/Rich';
import { ROOM_CONTENT, type RoomContent } from '../guide/roomContent';
import { roomTexts } from '../guide/search';
import { TeamBuilder } from '../guide/TeamBuilder';
import { useI18n } from '../i18n';
import { roster } from '../lib/roster';
import { forkPath, openFromGuide } from './templates';

const DUEL = BUILT_IN_TEMPLATES.find((x) => x.id === 'builtin-1v1')!.template.ruleset;

export function RoomGuidePage() {
  return (
    <GuideRoute guide="room" chapters={ROOM_CHAPTERS}>
      {(chapter) => <Guide current={chapter} />}
    </GuideRoute>
  );
}

function Guide({ current }: { current: RoomChapterId | null }) {
  const { lang } = useI18n();
  const c = ROOM_CONTENT[lang];
  const texts = useMemo(() => roomTexts(c), [c]);
  return (
    <GuideLayout guide="room" head={c.head} chapters={ROOM_CHAPTERS} leads={c.leads} texts={texts} current={current}>
      {current && (
        <Chapter id={current} lead={c.leads[current]}>
          <ChapterBody id={current} c={c} />
        </Chapter>
      )}
    </GuideLayout>
  );
}

function ChapterBody({ id, c }: { id: RoomChapterId; c: RoomContent }) {
  switch (id) {
    case 'overview':
      return (
        <>
          <Part id="overview-model">
            <P text={c.model.lead} />
            <Model c={c} />
            <Bullets items={c.model.points} />
          </Part>
          <Part id="overview-life">
            <Table head={c.life.head} rows={c.life.rows} />
            <P text={c.life.note} />
          </Part>
        </>
      );
    case 'create':
      return <Ways c={c} />;
    case 'simple':
      return <Simple c={c} />;
    case 'check':
      return (
        <>
          <SpecPart id="check-preview" c={c} />
          <Errors c={c} />
        </>
      );
    case 'live':
      return <Specs c={c} ids={['live-invite', 'live-lobby', 'live-powers', 'live-staff', 'live-fix', 'live-result']} />;
    case 'room':
      return <Specs c={c} ids={['room-type', 'room-title', 'room-names']} />;
    case 'join':
      return <Specs c={c} ids={['join-start', 'join-invite', 'join-size', 'join-grace']} />;
    case 'pool':
      return <Specs c={c} ids={['pool-killers', 'pool-maps', 'pool-map-draft']} />;
    case 'custom':
      return <Specs c={c} ids={['custom-blocks', 'custom-first', 'custom-steps', 'custom-repeat', 'custom-rights']} />;
    case 'sides':
      return <Specs c={c} ids={['sides-sets', 'sides-rules']} />;
    case 'timer':
      return <Specs c={c} ids={['timer-default', 'timer-zero']} />;
    case 'save':
      return <Specs c={c} ids={['save-units', 'save-places', 'save-json']} />;
  }
}

function Specs({ ids, c }: { ids: (keyof RoomContent['specs'])[]; c: RoomContent }) {
  return ids.map((id) => (
    <SpecPart key={id} id={id} c={c}>
      {id === 'live-powers' && <Table head={[c.labels.action, c.labels.staffed, c.labels.self]} rows={c.powers.map((p) => [p.action, p.staffed, p.self])} />}
    </SpecPart>
  ));
}

function Ways({ c }: { c: RoomContent }) {
  return (['create-template', 'create-custom', 'create-direct'] as const).map((id) => {
    const w = c.ways[id];
    return (
      <Part key={id} id={id} see={w.see}>
        <P text={w.when} />
        <Bullets ordered items={w.steps} />
        <Link
          to={id === 'create-template' ? '/' : id === 'create-custom' ? forkPath('builtin-1v1') : '/new'}
          className={buttonClass('secondary', 'md', 'max-sm:w-full')}
          data-testid={`guide-${id}`}
        >
          {w.action}
        </Link>
      </Part>
    );
  });
}

function Simple({ c }: { c: RoomContent }) {
  const navigate = useNavigate();
  const [builder, setBuilder] = useState<BuilderState>(loadBuilder);
  const duelPlan = useMemo(() => planSimpleDraft({ pool: DUEL.pool, bansPerTeam: 3, setCount: DUEL.setCount }, roster), []);

  useEffect(() => storeBuilder(builder), [builder]);

  return (
    <>
      <SpecPart id="simple-settings" c={c} />
      <SpecPart id="simple-math" c={c} />
      <SpecPart id="simple-order" c={c}>
        <figure>
          <figcaption className="mb-2 text-sm font-semibold">{c.orderExample}</figcaption>
          <DraftFlow plan={duelPlan} text={c.flow} killers={DUEL.pool} />
        </figure>
      </SpecPart>
      <Part id="simple-try" see={['simple-math', 'design-presets', 'example']}>
        <P text={c.builder.lead} />
        <TeamBuilder c={c} state={builder} onChange={setBuilder} onOpen={(s) => openFromGuide(navigate, s)} />
      </Part>
    </>
  );
}

/** One setting or control: where it is, what it does, its choices, how it behaves and an example. */
function SpecPart({ id, c, children }: { id: keyof RoomContent['specs']; c: RoomContent; children?: ReactNode }) {
  const s = c.specs[id];
  return (
    <Part id={id} see={s.see}>
      <p className="!mt-1 text-xs text-muted">
        <span className="mr-2 text-faint">{c.labels.where}</span>
        <Rich text={s.where} />
      </p>
      <P text={s.what} className="!text-fg" />
      {s.choices && <Terms items={s.choices} />}
      <div>
        <h4 className="mb-1.5 text-sm font-semibold">{c.labels.rules}</h4>
        <Bullets items={s.rules} />
      </div>
      {s.example && (
        <div className="rounded-md border border-accent/50 bg-accent/10 px-3 py-2">
          <h4 className="sr-only">{c.labels.example}</h4>
          <p className="text-sm leading-relaxed text-muted">
            <span aria-hidden className="mr-2 text-xs font-semibold text-fg">
              {c.labels.example}
            </span>
            <Rich text={s.example} />
          </p>
        </div>
      )}
      {children}
    </Part>
  );
}

/** Template (room settings + ruleset) → copied → room → result. Every box leads to its chapter. */
function Model({ c }: { c: RoomContent }) {
  const m = c.model;
  const box = 'block rounded-md border border-border bg-surface px-3 py-2 hover:border-border-strong hover:bg-surface-2';
  const text = (x: { name: string; body: string }) => (
    <>
      <span className="block text-sm font-semibold">{x.name}</span>
      <span className="block text-xs text-muted">{x.body}</span>
    </>
  );
  const to = (a: GuideAnchor, x: { name: string; body: string }) => (
    <Link to={guidePath(a)} className={box}>
      {text(x)}
    </Link>
  );
  return (
    <div className="grid gap-2 md:grid-cols-[minmax(0,2.4fr)_auto_minmax(0,1fr)] md:items-center" data-testid="guide-model">
      <div className="space-y-2 rounded-lg border-2 border-accent/60 bg-accent/10 p-3">
        <p>{text(m.template)}</p>
        {to('room', m.config)}
        <div className="space-y-2 rounded-md border border-border-strong bg-bg/40 p-2.5">
          <p>{text(m.ruleset)}</p>
          <ul className="grid gap-1.5 sm:grid-cols-2">
            {m.inRuleset.map((x) => (
              <li key={x.to}>{to(x.to, x)}</li>
            ))}
          </ul>
        </div>
      </div>
      <Arrow label={m.copy} />
      <div className="space-y-2">
        {to('live', m.room)}
        <IconDown className="mx-auto size-5 text-muted" />
        {to('live-result', m.result)}
      </div>
    </div>
  );
}

function Arrow({ label }: { label: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 text-xs font-medium break-keep text-muted md:max-w-20 md:flex-col md:text-center">
      {label}
      <IconDown className="size-5 md:-rotate-90" />
    </p>
  );
}

function Errors({ c }: { c: RoomContent }) {
  const { t } = useI18n();
  const e = c.errors;
  return (
    <Part id="check-errors">
      <P text={e.lead} />
      <dl className="divide-y divide-border">
        {e.list.map((x) => (
          <div key={x.what} className="py-2.5">
            <dt className="flex items-start gap-2 text-sm font-semibold">
              <StatusIcon tone={x.level === 'error' ? 'error' : 'warn'} className="mt-0.5" />
              <span>
                <span className="sr-only">{t(x.level === 'error' ? 'editor.issues.error' : 'editor.issues.warning')}: </span>
                {x.what}
              </span>
            </dt>
            <dd className="pl-6">
              <P text={x.to ? `${x.fix} → [[${x.to}]]` : x.fix} />
            </dd>
          </div>
        ))}
      </dl>
    </Part>
  );
}
