/** TanStack Router – code-based route tree. */
import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { EditorPage } from './routes/EditorPage';
import { ExamplesPage } from './routes/ExamplesPage';

const rootRoute = createRootRoute({ component: () => <Outlet /> });
const editorRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: EditorPage });
const examplesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/examples', component: ExamplesPage });

export const router = createRouter({ routeTree: rootRoute.addChildren([editorRoute, examplesRoute]) });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
