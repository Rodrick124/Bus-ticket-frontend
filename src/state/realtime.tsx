// Connects live updates to the signed-in user, and to the pages through `useRealtime`.
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { LIVE } from '../config.ts';
import { DEMO_KEY } from '../constants/demoKey.ts';
import { isAdminRole, isStaffRole } from '../constants/permissions.ts';
import { inboxPath, toNotification } from '../domain/notifications.ts';
import { followDemoData, realtime } from '../services/realtime.ts';
import { useAppDispatch } from '../store/index.ts';
import { checkSession } from '../store/slices/authSlice.ts';
import type { RealtimeEvent } from '../types/realtime.ts';
import { useI18n } from './language.tsx';
import { useSession } from './session.tsx';

/** Follow rooms while the component is on the page, and hear every event. */
export function useRealtime(onEvent: (event: RealtimeEvent) => void, rooms: string[] = []) {
  const latest = useRef(onEvent);
  useEffect(() => { latest.current = onEvent; });
  useEffect(() => realtime.listen((event) => latest.current(event)), []);

  const wanted = [...new Set(rooms)].sort().join(' ');
  useEffect(() => {
    const releases = wanted.split(' ').filter(Boolean).map((room) => realtime.join(room));
    return () => { for (const release of releases) release(); };
  }, [wanted]);
}

/** Keeps the connection in step with the session, and shows messages that can come at any time. */
export function RealtimeWatcher() {
  const { t } = useI18n();
  const { user } = useSession();
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  useEffect(() => (LIVE ? undefined : followDemoData(DEMO_KEY)), []);

  const identity = user && [user.email, user.role, user.operatorId].join(' ');
  useEffect(() => {
    if (!LIVE) return;
    realtime.setOnSessionEnded(() => { dispatch(checkSession()); });
    realtime.setIdentity(identity);
  }, [dispatch, identity]);

  const rooms: string[] = [];
  if (user && isAdminRole(user.role)) rooms.push('admin');
  if (user?.operatorId && isStaffRole(user.role)) rooms.push(`operator:${user.operatorId}`);

  useRealtime((event) => {
    if (event.type === 'notification:new') {
      const { type } = toNotification(event.data);
      // Paying for a booking sends three at once. One message shows the latest; the menu counts them.
      toast(t(`notificationTitle.${type}`), {
        id: 'notification',
        action: {
          label: t('passenger.viewNotifications'),
          onClick: () => navigate(inboxPath(user?.role)),
        },
      });
    } else if (event.type === 'alert') {
      const { kind, message, at } = event.data;
      toast.error(t(`alertTitle.${kind}`), {
        id: `${kind}:${at}`,
        // The backend writes these in English only.
        description: <span lang="en">{message}</span>,
        duration: 15_000,
      });
    }
  }, rooms);
  return null;
}
