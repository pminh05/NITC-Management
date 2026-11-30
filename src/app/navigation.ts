import { useEffect, useState } from 'react';

const paths = {
  overview: '/',
  board: '/tasks',
  calendar: '/calendar',
  leaderboard: '/leaderboard',
  analytics: '/analytics',
  docs: '/docs',
  meetings: '/meetings',
} as const;

export type MainView = keyof typeof paths;
const views = Object.keys(paths) as MainView[];
const boardStatuses = ['in_progress', 'pending_approval', 'overdue', 'completed'];

export function pagePath(view: MainView, department = 'all', status = 'all'): string {
  if (view !== 'board') return paths[view];
  const query = new URLSearchParams();
  if (department !== 'all') query.set('department', department);
  if (boardStatuses.includes(status)) query.set('status', status);
  const filters = query.toString();
  return filters ? `/tasks?${filters}` : paths.board;
}

export function readPage(url: URL, canManageMeetings?: boolean) {
  const pathname = url.pathname.replace(/\/+$/, '') || '/';
  let view = views.find(key => paths[key] === pathname) ?? 'overview';
  if (view === 'meetings' && canManageMeetings === false) view = 'overview';
  const status = url.searchParams.get('status');
  return {
    view,
    department: view === 'board' ? url.searchParams.get('department') || 'all' : 'all',
    status: view === 'board' && status && boardStatuses.includes(status) ? status : 'all',
  };
}

export function usePageNavigation(canManageMeetings?: boolean) {
  const [url, setUrl] = useState(() => new URL(window.location.href));
  useEffect(() => {
    const onPopState = () => setUrl(new URL(window.location.href));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const page = readPage(url, canManageMeetings);
  const path = pagePath(page.view, page.department, page.status);
  useEffect(() => {
    if (window.location.href === url.href && url.pathname + url.search !== path) {
      window.history.replaceState(window.history.state, '', path + url.hash);
      setUrl(new URL(window.location.href));
    }
  }, [url, path]);

  function navigate(view: MainView, department = 'all', status = 'all') {
    const destination = pagePath(view, department, status);
    if (window.location.pathname + window.location.search !== destination) {
      window.history.pushState(null, '', destination);
      setUrl(new URL(window.location.href));
    }
  }
  return { ...page, navigate };
}
