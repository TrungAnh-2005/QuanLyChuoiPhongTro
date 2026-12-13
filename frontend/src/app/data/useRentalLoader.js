import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../shared/api/client.js';
import { data, camel } from '../../shared/utils/data.js';
import { initial, resources } from './resources.js';
import { selectTenantResidency } from '../../features/tenants/tenant-residency.js';

function fetchEndpointMap(endpoints) {
  return Promise.allSettled(
    Object.entries(endpoints).map(async ([key, url]) => {
      const result = data(await api.get(url));
      return [key, Array.isArray(result) ? result.map(camel) : result?.content || result];
    })
  );
}

function countUnreadNotifications(notifications) {
  return Array.isArray(notifications)
    ? notifications.filter(n => !n.isRead && !n.read).length
    : 0;
}

function syncBoardingHousesCache(boardingHouses) {
  if (!Array.isArray(boardingHouses)) return;
  const serialized = JSON.stringify(
    boardingHouses.map(h => ({ ...h, code: h.code || `CS-${h.id}`, manager: h.managerName, floors: h.totalFloors || 1, status: h.status || 'ACTIVE' }))
  );
  if (localStorage.getItem('rental_boarding_houses') === serialized) return;
  localStorage.setItem('rental_boarding_houses', serialized);
  window.dispatchEvent(new Event('rental:data-loaded'));
}

export function useRentalLoader({ user, testMode, setState, setDrafts }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const silentInFlight = useRef(false);

  const pollLiveUpdates = useCallback(async () => {
    if (!user || silentInFlight.current) return;
    const version = generation.current;
    silentInFlight.current = true;
    try {
      const roleEndpoints = user.role === 'ADMIN'
        ? { notifications: '/notifications', landlords: '/auth/accounts', landlordProfiles: '/auth/profiles', boardingHouses: '/properties', invoices: '/invoices', saasInvoices: '/invoices/saas' }
        : user.role === 'STAFF'
          ? { notifications: '/notifications', roomRequests: '/contracts/requests', rooms: '/rooms', boardingHouses: '/properties', invoices: '/invoices', saasInvoices: '/invoices/saas', tickets: '/maintenance', ...(!testMode ? { landlords: '/auth/accounts/me', landlordProfiles: '/auth/profiles' } : {}) }
          : { notifications: '/notifications', roomRequests: '/contracts/requests', rooms: '/rooms', contracts: '/contracts', roomMembers: '/tenants/members', invoices: '/invoices', tickets: '/maintenance' };

      const results = await fetchEndpointMap(roleEndpoints);
      if (version !== generation.current) return;

      const patch = {};
      results.forEach((result) => {
        if (result.status === 'fulfilled') {
          const [key, value] = result.value;
          patch[key] = value;
        }
      });
      if (Object.keys(patch).length === 0) return;

      if (patch.notifications !== undefined) {
        patch.unreadNotificationCount = countUnreadNotifications(patch.notifications);
      }

      setState((prev) => {
        const changed = {};
        let hasChanges = false;
        Object.entries(patch).forEach(([key, value]) => {
          if (JSON.stringify(prev[key]) !== JSON.stringify(value)) {
            changed[key] = value;
            hasChanges = true;
          }
        });
        return hasChanges ? { ...prev, ...changed } : prev;
      });
      syncBoardingHousesCache(patch.boardingHouses);
    } catch {
      // Background sync silently ignores transient network errors to avoid disrupting active UI
    } finally {
      silentInFlight.current = false;
    }
  }, [user?.id, user?.role, testMode, setState]);

  const refreshData = useCallback(async () => {
    if (!user) return;
    const version = ++generation.current;
    setLoading(true); setError('');
    const isTenant = user.role === 'TENANT';
    const baseResources = isTenant
      ? { roomRequests: '/contracts/requests', roomMembers: '/tenants/members', roommateRequestsV2: '/tenants/roommate-requests', moveOutSettlements: '/contracts/settlements', meterDisputes: '/meters/disputes', houseServiceConfigs: '/rooms/service-configs' }
      : resources;
    const endpoints = {
      rooms: '/rooms',
      tenants: '/tenants',
      contracts: '/contracts',
      invoices: '/invoices',
      tickets: '/maintenance',
      boardingHouses: '/properties',
      ...baseResources,
      readings: '/meters/readings',
      notifications: '/notifications',
      ...(!isTenant ? { revenueReport: '/reports/revenue' } : {}),
      ...(!testMode && user.role === 'STAFF' ? { landlords: '/auth/accounts/me', landlordProfiles: '/auth/profiles' } : {}),
      ...(user.role === 'ADMIN' ? { landlords: '/auth/accounts', landlordProfiles: '/auth/profiles', auditLogs: '/auth/audit-logs', systemIntegrations: '/auth/integrations', microservices: '/reports/system-status' } : {})
    };
    const results = await fetchEndpointMap(endpoints);
    if (version !== generation.current) return;
    const next = { ...initial }; const failures = [];
    let readingsBatchLoaded = false;
    results.forEach((result, index) => {
      const key = Object.keys(endpoints)[index];
      if (result.status === 'fulfilled') {
        next[key] = result.value[1];
        if (key === 'readings') readingsBatchLoaded = true;
      } else if (key !== 'readings') {
        failures.push(`${key}: ${result.reason.message}`);
      }
    });
    next.unreadNotificationCount = countUnreadNotifications(next.notifications);
    setState(next);
    setLoading(false); setError(failures.join('; '));
    // One-way compatibility cache for existing display-only selectors. Never read as authoritative data.
    syncBoardingHousesCache(next.boardingHouses);
    if (!readingsBatchLoaded) {
      let targetRooms = next.rooms;
      if (isTenant) {
        const { activeContracts } = selectTenantResidency({
          user,
          tenants: next.tenants,
          contracts: next.contracts,
          roomMembers: next.roomMembers,
          rooms: next.rooms,
          boardingHouses: next.boardingHouses,
        });
        const myRoomIds = new Set(activeContracts.map(c => String(c.roomId)));
        targetRooms = next.rooms.filter(r => myRoomIds.has(String(r.id)));
      } else {
        targetRooms = next.rooms.filter(r => r.status === 'OCCUPIED');
      }
      if (targetRooms.length > 0) {
        const readingResults = await Promise.allSettled(targetRooms.map(async room => [room.id, data(await api.get(`/meters/rooms/${room.id}`))]));
        if (version === generation.current) setState(prev => ({ ...prev, readings: readingResults.filter(r => r.status === 'fulfilled').flatMap(r => r.value[1].map(reading => ({ ...camel(reading), roomId: r.value[0] }))) }));
      }
    }
  }, [user?.id, user?.role, testMode, setState]);
  useEffect(() => { localStorage.setItem('rental_boarding_houses','[]'); window.dispatchEvent(new Event('rental:data-loaded')); setState(initial); setDrafts({}); if (user) refreshData(); else { generation.current++; setLoading(false); } }, [refreshData, setState, setDrafts]);

  useEffect(() => {
    if (!user) return;
    const pollIfVisible = () => {
      if (document.visibilityState === 'visible') {
        pollLiveUpdates();
      }
    };
    const intervalId = window.setInterval(pollIfVisible, 3000);
    window.addEventListener('focus', pollLiveUpdates);
    document.addEventListener('visibilitychange', pollIfVisible);

    let channel = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('rental_realtime_sync');
        channel.onmessage = () => {
          pollLiveUpdates();
        };
      }
    } catch {}

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', pollLiveUpdates);
      document.removeEventListener('visibilitychange', pollIfVisible);
      try { channel?.close(); } catch {}
    };
  }, [user?.id, user?.role, pollLiveUpdates]);

  return { loading, error, refreshData };
}
