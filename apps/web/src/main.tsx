import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { I18nProvider } from './i18n';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import './styles.css';

// Each page loads its own code on demand (the editor and live room are the heavy parts).
const NewRoomPage = lazy(() => import('./pages/NewRoomPage').then((m) => ({ default: m.NewRoomPage })));
const JoinPage = lazy(() => import('./room/JoinPage').then((m) => ({ default: m.JoinPage })));
const RoomPage = lazy(() => import('./room/RoomPage').then((m) => ({ default: m.RoomPage })));
const SavedPage = lazy(() => import('./pages/SavedPage').then((m) => ({ default: m.SavedPage })));
const ResultPage = lazy(() => import('./result/ResultPage').then((m) => ({ default: m.ResultPage })));

// DEV ONLY: mock room/result views (tree-shaken from production builds).
const DevRoomPage = import.meta.env.DEV ? lazy(() => import('./room/dev/DevRoomPage')) : null;

// Routes
//   /                     home: create a room, saved rulesets and killer pools
//   /new                  editor: room settings + ruleset → create
//   /r/:roomId/join#t=…   any invitation or manage link: enter a display name, then the room
//   /r/:roomId            live room (needs a stored session for this room)
//   /result/:resultId     read-only shared result
//   /saved/:id#t=…        a server-saved ruleset or killer pool (management or copy link)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/new" element={<NewRoomPage />} />
            <Route path="/r/:roomId/join" element={<JoinPage />} />
            <Route path="/r/:roomId" element={<RoomPage />} />
            <Route path="/result/:resultId" element={<ResultPage />} />
            <Route path="/saved/:id" element={<SavedPage />} />
            {DevRoomPage && (
              <Route
                path="/dev/room/:mock?"
                element={<DevRoomPage />}
              />
            )}
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
);
