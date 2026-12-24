import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import { I18nProvider } from './i18n';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';
import './styles.css';

// Its long list of font pieces must not hold up the first paint.
void import('./fonts-ja.css');

// Each page loads its own code on demand (the editor and live room are the heavy parts).
const NewRoomPage = lazy(() => import('./pages/NewRoomPage').then((m) => ({ default: m.NewRoomPage })));
const JoinPage = lazy(() => import('./room/JoinPage').then((m) => ({ default: m.JoinPage })));
const RoomPage = lazy(() => import('./room/RoomPage').then((m) => ({ default: m.RoomPage })));
const TemplatePage = lazy(() => import('./pages/TemplatePage').then((m) => ({ default: m.TemplatePage })));
const SavedPage = lazy(() => import('./pages/SavedPage').then((m) => ({ default: m.SavedPage })));
const ResultPage = lazy(() => import('./result/ResultPage').then((m) => ({ default: m.ResultPage })));
const GuidePage = lazy(() => import('./pages/GuidePage').then((m) => ({ default: m.GuidePage })));
const RoomGuidePage = lazy(() => import('./pages/RoomGuidePage').then((m) => ({ default: m.RoomGuidePage })));
const OrganizerGuidePage = lazy(() => import('./pages/OrganizerGuidePage').then((m) => ({ default: m.OrganizerGuidePage })));
const TutorialPage = lazy(() => import('./tutorial/TutorialPage').then((m) => ({ default: m.TutorialPage })));

// DEV ONLY: mock room/result views (tree-shaken from production builds).
const DevRoomPage = import.meta.env.DEV ? lazy(() => import('./room/dev/DevRoomPage')) : null;

// Routes
//   /                     home: create a room from a template, saved templates, rulesets and killer pools
//   /new                  editor: room settings + ruleset → create
//   /template/new         editor: a new room template; ?from=<built-in or saved id> starts from a copy of one;
//                         ?guide=<id> from an example of the guides (pages/templates.ts)
//   /template/:id         editor: change a template of this browser's list
//   /r/:roomId/join#t=…   any invitation or manage link: enter a display name, then the room
//   /r/:roomId            live room (needs a stored session for this room)
//   /result/:resultId     read-only shared result
//   /saved/:id#t=…        a server-saved template, ruleset or killer pool (management or copy link)
//   /guide                quick reference guide for invited players
//   /guide/room           guide to creating a room: every setting and control; /guide/room/:chapter is one chapter
//   /guide/organizer      guide for organizers: finished setups, preparation and the day; chapters likewise
//   /tutorial             interactive practice draft for invited players (browser-only)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/new" element={<NewRoomPage />} />
            <Route path="/template/new" element={<TemplatePage />} />
            <Route path="/template/:id" element={<TemplatePage />} />
            <Route path="/r/:roomId/join" element={<JoinPage />} />
            <Route path="/r/:roomId" element={<RoomPage />} />
            <Route path="/result/:resultId" element={<ResultPage />} />
            <Route path="/saved/:id" element={<SavedPage />} />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/guide/room/:chapter?" element={<RoomGuidePage />} />
            <Route path="/guide/organizer/:chapter?" element={<OrganizerGuidePage />} />
            <Route path="/tutorial" element={<TutorialPage />} />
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
