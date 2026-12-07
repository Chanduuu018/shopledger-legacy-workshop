import { createClient } from '@supabase/supabase-js';

export const statuses = {open:'Open', break:'On break', closed:'Closed'} as const;
export type Status = keyof typeof statuses;
export type Queue = { count: number; status: Status; updated_at: string | null; version?: number };
export type Change = { action: 'delta' | 'set' | 'status'; value: number | Status };
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
const storageKey = 'queuecheck.demo.queue';
const initial: Queue = { count: 8, status: 'open', updated_at: new Date().toISOString() };
export const sitesMode = import.meta.env.VITE_QUEUECHECK_SITES === 'true';
export const demoMode = !sitesMode && !supabase;

export class QueueRequestError extends Error {
  constructor(readonly status: number) { super('Queue request failed'); }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, { cache: 'no-store', ...options });
  if (!response.ok) throw new QueueRequestError(response.status);
  return response.json();
}

export function readStaffSession() {
  return request<{ staffId: string | null; canManage: boolean }>('/api/staff/session');
}
function post<T>(path: string, body: object) {
  return request<T>(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
}

export const signInStaff = (staffId: string, password: string) =>
  post<{ staffId: string }>('/api/staff/sign-in', { staffId, password });
export const createStaffAccount = (staffId: string, password: string) =>
  post<{ staffId: string }>('/api/staff/accounts', { staffId, password });
export const signOutStaff = () => post<{ staffId: null }>('/api/staff/sign-out', {});

export async function readQueue(): Promise<Queue> {
  if (sitesMode) return request<Queue>('/api/queue');
  if (supabase) {
    const {data, error} = await supabase.from('queue').select('count,status,updated_at').eq('id',1).single();
    if (error) throw error;
    return data as Queue;
  }
  const stored = localStorage.getItem(storageKey);
  if (stored) return JSON.parse(stored) as Queue;
  localStorage.setItem(storageKey, JSON.stringify(initial));
  return initial;
}

export function subscribe(update: () => void) {
  if (sitesMode) {
    const refresh = () => update();
    const timer = window.setInterval(refresh, 3000);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', refresh); };
  }
  if (supabase) {
    const client = supabase;
    const channel = client.channel('queue-board').on('postgres_changes',
      {event:'UPDATE', schema:'public',table:'queue',filter:'id=eq.1'}, update)
      .subscribe(status => { if (status === 'SUBSCRIBED') update(); });
    return () => { void client.removeChannel(channel); };
  }
  const handleStorage = (event: StorageEvent) => { if (event.key === storageKey) update(); };
  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}

export async function updateQueue(change: Change): Promise<Queue> {
  if (sitesMode) {
    return post<Queue>('/api/queue', change);
  }
  if (supabase) {
    const {data,error} = await supabase.rpc('update_queue', {
      operation: change.action, amount: typeof change.value === 'number' ? change.value : null,
      new_status: typeof change.value === 'string' ? change.value : null,
    });
    if (error) throw error;
    return data as Queue;
  }
  const apply = async () => {
    const queue = await readQueue();
    if (change.action === 'status') queue.status = change.value as Status;
    else if (change.action === 'delta') queue.count = Math.max(0, Math.min(999, queue.count + Number(change.value)));
    else queue.count = Number(change.value);
    queue.updated_at = new Date().toISOString();
    localStorage.setItem(storageKey, JSON.stringify(queue));
    return queue;
  };
  return navigator.locks ? navigator.locks.request(storageKey, apply) : apply();
}
