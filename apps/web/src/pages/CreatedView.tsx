// A new room's links, after creating it from the editor or from a template.
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { sideNamesOf, type CreateRoomResponse, type RoomConfig } from '@pb/core';
import { GuideLink } from '../components/GuideLink';
import { Button, buttonClass, CopyField, IconExternal, Notice } from '../components/ui';
import { useI18n } from '../i18n';
import { shownTeamNames } from '../lib/sideNames';

export interface Created {
  response: CreateRoomResponse;
  config: RoomConfig;
  /** Something to know about how it was created. */
  notice?: string;
}

const PRIMARY = buttonClass('primary', 'lg');
const SECONDARY = buttonClass('secondary', 'lg');

export function CreatedView({ created, onAnother }: { created: Created; onAnother: () => void }) {
  const { t } = useI18n();
  const { response, config, notice } = created;
  const { links } = response;
  const copy = { copyLabel: t('btn.copy'), copiedLabel: t('btn.copied') };
  const staffed = config.mode === 'staffed';
  const names = shownTeamNames(config.teamNames, config.sideNames, t);
  const byPlayer = sideNamesOf(config) === 'player';
  // In a player room with one link, the creator is most likely one of the two players.
  const joinHere = byPlayer ? links.open : undefined;
  const inviteDesc = byPlayer ? 'home.new.playerInviteDesc' : 'home.new.teamInviteDesc';

  // This replaces what was on the page: move there for keyboard and screen reader users.
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  return (
    <div className="grid gap-4">
      <div>
        <p className="text-sm font-medium text-pick">✓ {t('home.new.created')}</p>
        <h1 ref={heading} tabIndex={-1} className="mt-1 text-xl font-bold outline-none">
          {config.title}
        </h1>
        <p className="mt-1 text-sm text-muted">
          {t('home.new.createdIntro')} <GuideLink to="live-invite">{t('guide.link.invite')}</GuideLink>
        </p>
      </div>
      {notice && <Notice tone="warn">{notice}</Notice>}

      <section aria-labelledby="invites-h" className="grid gap-2">
        <h2 id="invites-h" className="text-base font-semibold">
          {t('home.new.invitesTitle')}
        </h2>
        {config.joinMode === 'perTeam' ? (
          <>
            {links.team1 && (
              <CopyField
                {...copy}
                accent="border-l-team1"
                label={t('home.new.teamInvite', { team: names[0] })}
                description={t(inviteDesc, { team: names[0] })}
                value={links.team1}
              />
            )}
            {links.team2 && (
              <CopyField
                {...copy}
                accent="border-l-team2"
                label={t('home.new.teamInvite', { team: names[1] })}
                description={t(inviteDesc, { team: names[1] })}
                value={links.team2}
              />
            )}
          </>
        ) : (
          links.open && (
            <CopyField
              {...copy}
              label={t('home.new.openLink')}
              description={t(byPlayer ? 'home.new.openLinkPlayersDesc' : 'home.new.openLinkDesc')}
              value={links.open}
            />
          )
        )}
        <Notice>
          <p>{t(config.joinMode === 'open' ? 'home.new.playOpen' : byPlayer ? 'home.new.playPerPlayer' : 'home.new.playPerTeam')}</p>
          <p>{t(staffed ? 'home.new.privateStaff' : 'home.new.privateSetup')}</p>
        </Notice>
      </section>

      <section aria-labelledby="manage-h" className="grid gap-2">
        <h2 id="manage-h" className="text-base font-semibold">
          {t(staffed ? 'home.new.staffTitle' : 'home.new.setupTitle')}
        </h2>
        <CopyField
          {...copy}
          accent="border-l-warn"
          label={t(staffed ? 'home.new.staffLink' : 'home.new.setupLink')}
          description={t(staffed ? 'home.new.staffLinkDesc' : 'home.new.setupLinkDesc')}
          value={links.manage}
        />
        <Notice tone="warn">{t('home.new.keepPrivate')}</Notice>
      </section>

      <p className="text-xs text-muted">{t('home.new.linksLater')}</p>

      <div className="flex flex-wrap gap-2">
        {joinHere && (
          <a href={joinHere} className={PRIMARY}>
            {t('home.new.joinAsPlayer')}
          </a>
        )}
        <a href={links.manage} className={joinHere ? SECONDARY : PRIMARY}>
          <IconExternal />
          {t(staffed ? 'home.new.openRoomStaff' : 'home.new.openRoomSetup')}
        </a>
        <Button size="lg" onClick={onAnother}>
          {t('home.new.another')}
        </Button>
        <Link to="/" className="inline-flex h-11 items-center px-3 text-sm text-muted hover:text-fg">
          {t('nav.home')}
        </Link>
      </div>
    </div>
  );
}
