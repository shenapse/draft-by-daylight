// /tutorial — interactive practice draft for first-time invited players.
// Runs entirely in the browser using the real RoomScreen and @pb/core engine.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { RoomView } from '@pb/core';
import { Button, buttonClass } from '../components/ui';
import { useT, type MessageKey } from '../i18n';
import { ResultView } from '../result/ResultPage';
import { RoomScreen } from '../room/RoomPage';
import { ToastProvider } from '../room/toast';
import { useTutorialRoom } from './useTutorialRoom';

const TOTAL_STEPS = 7;

interface CoachStep {
  number: number;
  title: MessageKey;
  body: MessageKey;
  tone: 'accent' | 'pick' | 'warn' | 'neutral';
}

function resolveCoachStep(view: RoomView, viewingResult: boolean): CoachStep {
  if (viewingResult) {
    return {
      number: 7,
      title: 'tutorial.step.result.title',
      body: 'tutorial.step.result.body',
      tone: 'pick',
    };
  }
  if (view.status === 'abandoned') {
    return {
      number: 7,
      title: 'tutorial.step.abandoned.title',
      body: 'tutorial.step.abandoned.body',
      tone: 'warn',
    };
  }
  if (view.status === 'finalized') {
    return {
      number: 7,
      title: 'tutorial.step.done.title',
      body: 'tutorial.step.done.body',
      tone: 'pick',
    };
  }
  if (view.status === 'lobby') {
    if (!view.me.isCaptain) {
      return {
        number: 1,
        title: 'tutorial.step.claimCaptain.title',
        body: 'tutorial.step.claimCaptain.body',
        tone: 'accent',
      };
    }
    return {
      number: 2,
      title: 'tutorial.step.ready.title',
      body: 'tutorial.step.ready.body',
      tone: 'accent',
    };
  }
  if (view.abandonRequest) {
    return {
      number: 6,
      title: 'tutorial.step.abandonWait.title',
      body: 'tutorial.step.abandonWait.body',
      tone: 'warn',
    };
  }
  if (view.undoRequest) {
    return {
      number: 5,
      title: 'tutorial.step.undoWait.title',
      body: 'tutorial.step.undoWait.body',
      tone: 'neutral',
    };
  }
  if (view.status === 'complete') {
    return view.finalize.confirmed.team1
      ? {
          number: 7,
          title: 'tutorial.step.finalizeWait.title',
          body: 'tutorial.step.finalizeWait.body',
          tone: 'neutral',
        }
      : {
          number: 7,
          title: 'tutorial.step.finalize.title',
          body: 'tutorial.step.finalize.body',
          tone: 'accent',
        };
  }

  const draft = view.draft;
  const p = draft?.pending ?? null;
  if (p?.type === 'confirmToss') {
    return p.confirmed.team1
      ? {
          number: 3,
          title: 'tutorial.step.tossWait.title',
          body: 'tutorial.step.tossWait.body',
          tone: 'neutral',
        }
      : {
          number: 3,
          title: 'tutorial.step.toss.title',
          body: 'tutorial.step.toss.body',
          tone: 'accent',
        };
  }

  const hasPicks = draft?.sets.some((s) => s.killer !== null) ?? false;
  if (p?.type === 'select') {
    const stepNumber = p.kind === 'pick' ? 5 : hasPicks ? 6 : 4;
    if (p.team !== 'team1') {
      return {
        number: stepNumber,
        title: 'tutorial.step.waitOpponent.title',
        body: 'tutorial.step.waitOpponent.body',
        tone: 'neutral',
      };
    }
    if (p.kind === 'pick') {
      return {
        number: 5,
        title: 'tutorial.step.pick.title',
        body: 'tutorial.step.pick.body',
        tone: 'pick',
      };
    }
    return hasPicks
      ? {
          number: 6,
          title: 'tutorial.step.extraBan.title',
          body: 'tutorial.step.extraBan.body',
          tone: 'accent',
        }
      : {
          number: 4,
          title: 'tutorial.step.ban.title',
          body: 'tutorial.step.ban.body',
          tone: 'accent',
        };
  }

  return {
    number: 4,
    title: 'tutorial.step.waitOpponent.title',
    body: 'tutorial.step.waitOpponent.body',
    tone: 'neutral',
  };
}

export function TutorialPage() {
  return (
    <ToastProvider>
      <TutorialInner />
    </ToastProvider>
  );
}

function TutorialInner() {
  const t = useT();
  const { view, resultDoc, send, reset } = useTutorialRoom();
  const [viewingResult, setViewingResult] = useState(false);

  useEffect(() => {
    const prev = document.title;
    document.title = `${t('tutorial.pageTitle')} — ${t('app.name')}`;
    return () => {
      document.title = prev;
    };
  }, [t]);

  const handleRestart = () => {
    setViewingResult(false);
    reset();
  };

  const step = resolveCoachStep(view, viewingResult && !!resultDoc);

  return (
    <div className="flex min-h-dvh flex-col">
      <TutorialCoachBar
        step={step}
        canViewResult={view.status === 'finalized' && !!resultDoc}
        viewingResult={viewingResult && !!resultDoc}
        onViewResult={() => setViewingResult(true)}
        onBackToBoard={() => setViewingResult(false)}
        onRestart={handleRestart}
      />
      {viewingResult && resultDoc ? (
        <ResultView doc={resultDoc} practice />
      ) : (
        <RoomScreen
          view={view}
          send={send}
          status="open"
          clockOffset={0}
          practice
          onViewResult={resultDoc ? () => setViewingResult(true) : undefined}
        />
      )}
    </div>
  );
}

function TutorialCoachBar({
  step,
  canViewResult,
  viewingResult,
  onViewResult,
  onBackToBoard,
  onRestart,
}: {
  step: CoachStep;
  canViewResult: boolean;
  viewingResult: boolean;
  onViewResult: () => void;
  onBackToBoard: () => void;
  onRestart: () => void;
}) {
  const t = useT();
  // The room below fills the rest of the screen, so it needs the bar's height. Set on the root for
  // whatever else has to stay clear of the bar.
  const bar = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty('--pb-top-offset', `${Math.ceil(el.getBoundingClientRect().height)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--pb-top-offset');
    };
  }, []);
  const toneBorder =
    step.tone === 'pick'
      ? 'border-pick/60 bg-pick/10'
      : step.tone === 'warn'
        ? 'border-warn/60 bg-warn/10'
        : step.tone === 'accent'
          ? 'border-accent/60 bg-accent/12'
          : 'border-border-strong bg-surface-2';

  return (
    <aside
      ref={bar}
      aria-label={t('tutorial.pageTitle')}
      data-testid="tutorial-bar"
      data-step={step.number}
      className={`sticky top-0 z-30 border-b px-3 py-2 backdrop-blur ${toneBorder}`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1.5">
        <div className="flex items-center gap-2">
          <span className="rounded bg-accent px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-white uppercase">
            {t('tutorial.badge')}
          </span>
          <span className="font-mono text-xs text-muted">
            {t('tutorial.stepCount', { current: step.number, total: TOTAL_STEPS })}
          </span>
        </div>

        <div className="min-w-0 flex-1 basis-60" role="status" aria-live="polite">
          <p className="text-sm font-semibold leading-snug">{t(step.title)}</p>
          <p className="text-xs leading-snug text-muted">{t(step.body)}</p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {canViewResult && !viewingResult && (
            <Button size="sm" variant="primary" onClick={onViewResult} data-testid="tutorial-view-result">
              {t('tutorial.viewResult')}
            </Button>
          )}
          {viewingResult && (
            <Button size="sm" onClick={onBackToBoard} data-testid="tutorial-back-board">
              {t('tutorial.backToBoard')}
            </Button>
          )}
          <Button size="sm" onClick={onRestart} data-testid="tutorial-restart">
            {t('tutorial.restart')}
          </Button>
          <Link to="/guide" className={buttonClass('ghost', 'sm')} data-testid="tutorial-guide">
            {t('guide.nav')}
          </Link>
          <Link to="/" className={buttonClass('ghost', 'sm')}>
            {t('tutorial.exit')}
          </Link>
        </div>
      </div>
    </aside>
  );
}
