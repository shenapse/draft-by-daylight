// DEV ONLY (routes guarded by import.meta.env.DEV): render the room UI from mock views.
//   /dev/room            index of mocks
//   /dev/room/:mock      one mock view (commands are logged, not sent)
//   /dev/result          mock result page
import { useCallback, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import type { Command } from '@pb/core';
import { ResultView } from '../../result/ResultPage';
import { RoomScreen } from '../RoomPage';
import { ToastProvider } from '../toast';
import type { SendFn } from '../useRoom';
import { mockResult, MOCK_VIEWS } from './mockViews';

export default function DevRoomPage() {
  const { mock } = useParams();
  const send = useCallback<SendFn>(async (cmd: Command) => {
    console.info('[mock send]', cmd);
    return { ok: true };
  }, []);
  const view = useMemo(() => (mock && MOCK_VIEWS[mock] ? MOCK_VIEWS[mock]() : null), [mock]);
  if (mock === 'result') return <ResultView doc={mockResult()} />;
  if (!view)
    return (
      <main className="p-6">
        <h1 className="mb-2 text-lg font-semibold">Mock room views</h1>
        <ul className="list-disc pl-5">
          {[...Object.keys(MOCK_VIEWS), 'result'].map((k) => (
            <li key={k}>
              <Link className="text-team1 underline" to={`/dev/room/${k}`}>
                {k}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    );
  return (
    <ToastProvider>
      <RoomScreen view={view} send={send} status="open" clockOffset={0} />
    </ToastProvider>
  );
}
