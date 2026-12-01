import { type FormEvent, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, AlertTriangle, ArrowUpRight, Building2, Clock3, Info, LockKeyhole, Minus, Plus, Radio, UsersRound } from 'lucide-react';
import { type Change, type Queue, type Status, demoMode, QueueRequestError, readQueue, readStaffSession, sitesMode, statuses, subscribe, supabase, updateQueue } from './queue';
import './style.css';

const staffPage = location.pathname.replace(/\/$/, '') === '/staff' || location.hash === '#staff';
const staleAfter = 15 * 60_000;
const signInPath = '/signin-with-chatgpt?return_to=%2Fstaff%2F';
const signOutPath = '/signout-with-chatgpt?return_to=%2F';
type StaffAccess = 'checking' | 'guest' | 'staff' | 'denied' | 'unavailable';

function latestQueue(current: Queue | undefined, incoming: Queue) {
  if (!current) return incoming;
  if (current.version !== undefined && incoming.version !== undefined) {
    return current.version > incoming.version ? current : incoming;
  }
  if (current.updated_at && incoming.updated_at && current.updated_at > incoming.updated_at) return current;
  return incoming;
}

function App() {
  const [queue, setQueue] = useState<Queue>();
  const [now, setNow] = useState(Date.now);
  const [access, setAccess] = useState<StaffAccess>(() => {
    if (!demoMode) return 'checking';
    return sessionStorage.getItem('queuecheck.demo.staff') === '1' ? 'staff' : 'guest';
  });
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [updated, setUpdated] = useState(false);
  const [readError, setReadError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [count, setCount] = useState('');
  useEffect(() => {
    let active = true;
    let request = 0;
    const refresh = async () => {
      const current = ++request;
      try {
        const next = await readQueue();
        if (active && current === request) { setQueue(previous => latestQueue(previous, next)); setReadError(false); }
      } catch { if (active && current === request) setReadError(true); }
    };
    const dispose = subscribe(() => { void refresh(); });
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const reconcile = sitesMode ? undefined : window.setInterval(() => { void refresh(); }, 30_000);
    return () => { active = false; dispose(); clearInterval(timer); clearInterval(reconcile); };
  }, []);
  useEffect(() => {
    if (!staffPage) return;
    if (sitesMode) {
      let active = true;
      readStaffSession().then(session => {
        if (active) setAccess(session.staff ? 'staff' : session.signedIn ? 'denied' : 'guest');
      }).catch(() => { if (active) setAccess('unavailable'); });
      return () => { active = false; };
    }
    if (!supabase) return;
    const {data} = supabase.auth.onAuthStateChange((_event, session) => {
      const claim = session?.user.app_metadata.queue_staff;
      setAccess(!session ? 'guest' : claim === true || claim === 'true' ? 'staff' : 'denied');
    });
    return () => data.subscription.unsubscribe();
  }, [sessionAttempt]);
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const fields = new FormData(event.currentTarget);
      if (supabase) {
        const {error} = await supabase.auth.signInWithPassword({email:String(fields.get('email')),password:String(fields.get('password'))});
        if (error) throw error;
      } else {
        sessionStorage.setItem('queuecheck.demo.staff', '1');
        setAccess('staff');
      }
    } catch { setError('Sign-in failed. Check your email and password.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    setError('');
    if (supabase) {
      const {error} = await supabase.auth.signOut();
      if (error) { setError('Could not sign out. Please try again.'); return; }
    } else sessionStorage.removeItem('queuecheck.demo.staff');
    setAccess('guest');
  }
  async function change(change: Change) {
    setBusy(true);
    setError('');
    setUpdated(false);
    try {
      const next = await updateQueue(change);
      setQueue(previous => latestQueue(previous, next));
      setReadError(false);
      setUpdated(true);
      if (change.action === 'set') setCount('');
    } catch (error) {
      if (error instanceof QueueRequestError && (error.status === 401 || error.status === 403)) {
        setAccess(error.status === 401 ? 'guest' : 'denied');
      } else setError('Could not update the queue. Check your connection and try again.');
    } finally { setBusy(false); }
  }
  const stale = queue && (!queue.updated_at || now - Date.parse(queue.updated_at) >= staleAfter);
  const status = queue?.status;
  const timestamp = queue?.updated_at && new Date(queue.updated_at).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
  return <div className="shell">
    <header><div className="header-inner">
      <a className="brand" href="/"><span className="brand-icon"><Activity size={20}/></span>QueueCheck<span className="brand-dot">.</span></a>
      <nav aria-label="Queue views"><a aria-current={!staffPage ? 'page' : undefined} href="/"><UsersRound size={15}/> Student view</a><a aria-current={staffPage ? 'page' : undefined} href="/staff/"><LockKeyhole size={14}/> Staff view</a></nav>
    </div></header>
    <main>
      <div className="page-heading"><div className="office-icon"><Building2 size={25}/></div>
        <div className="eyebrow">CAMPUS SERVICES <span>/</span> {staffPage ? 'STAFF' : 'QUEUE BOARD'}</div>
        <h1>{staffPage ? (access === 'staff' ? 'Staff dashboard' : 'Staff sign-in') : 'College Admin Office'}</h1>
        <p>{staffPage ? 'Manage the College Admin Office queue.' : 'Check the queue before you head over.'}</p>
      </div>
      {!staffPage && <>
        <section className="board" aria-label="Queue status">
          <div className="board-top"><span><Radio size={17}/> QUEUE STATUS</span>{status && <span className={'status '+status}><i/>{statuses[status]}</span>}</div>
          <div className="board-center" aria-live="polite"><span className="case"><UsersRound size={16}/> CURRENT QUEUE</span><strong>{queue?.count ?? '–'}</strong><span className="waiting">{queue?.count === 1 ? 'person waiting' : 'people waiting'}</span></div>
          <div className="board-foot"><span><Clock3 size={15}/> {timestamp ? 'Updated at '+timestamp+' IST' : 'Awaiting update'}</span><span className="counter">Counter 1</span></div>
        </section>
        {(readError || stale) && <div className="notice warning" role="status"><AlertTriangle size={19}/>{stale || queue ? 'Queue status may be out of date.' : 'Queue status is temporarily unavailable.'}</div>}
        <div className="notice"><Info size={19}/><div><b>Office note</b><p>Counter 1 is handling all requests today.</p></div></div>
      </>}
      {staffPage && access === 'checking' && <section className="panel" role="status">Checking staff access…</section>}
      {staffPage && access === 'unavailable' && <section className="panel signin">
        <h2>Staff sign-in unavailable</h2><p>QueueCheck could not check your account. Try again.</p>
        <button className="secondary" onClick={() => { setAccess('checking'); setSessionAttempt(value => value + 1); }}>Try again</button>
      </section>}
      {staffPage && access === 'denied' && <section className="panel signin">
        <h2>Staff access required</h2><p>Sign in with a staff account authorized to manage this queue.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {sitesMode ? <a className="button secondary" href={signOutPath} target="_top">Sign out</a> :
          <button className="secondary" onClick={signOut}>Sign out</button>}
      </section>}
      {staffPage && access === 'guest' && sitesMode && <section className="panel signin">
        <h2>Sign in to QueueCheck</h2><p>Use the ChatGPT account authorized by your office.</p>
        <a className="button primary" href={signInPath} target="_top">Sign in with ChatGPT</a>
      </section>}
      {staffPage && access === 'guest' && !sitesMode && <form onSubmit={signIn} className="panel signin">
        <h2>{demoMode ? 'Demo staff access' : 'Sign in to QueueCheck'}</h2>
        {demoMode ? <p>Use the demo dashboard to update the sample queue. Changes sync across tabs in this browser.</p> : <>
          <label>Email<input name="email" type="email" autoComplete="username" required/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required/></label></>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{demoMode ? 'Enter demo dashboard' : 'Sign in'}</button>
      </form>}
      {staffPage && access === 'staff' && <section className="panel">
        <div className="panel-title"><h2>Counter 1</h2>{sitesMode ?
          <a className="button secondary" href={signOutPath} target="_top">Sign out</a> :
          <button className="secondary" onClick={signOut}>Sign out</button>}</div>
        <div className="controls"><button className="secondary square" aria-label="Decrease queue by one" disabled={busy || !queue?.count} onClick={() => change({action:'delta',value:-1})}><Minus size={22}/></button><div aria-live="polite"><strong>{queue?.count ?? '–'}</strong><small>people waiting</small></div><button className="primary square" aria-label="Increase queue by one" disabled={busy || !queue || queue.count >= 999} onClick={() => change({action:'delta',value:1})}><Plus size={22}/></button></div>
        <form className="set" onSubmit={event => { event.preventDefault(); if (count !== '') void change({action:'set', value:Number(count)}); }}><label>Queue count<input type="number" min="0" max="999" step="1" required value={count} onChange={event => setCount(event.target.value)}/></label><button className="primary" disabled={busy || !queue || count === ''}>Set count</button></form>
        <fieldset><legend>Counter status</legend><div className="status-options">{(Object.entries(statuses) as [Status,string][]).map(([value,label]) => <button key={value} className="secondary" aria-pressed={status===value} disabled={busy || !queue} onClick={() => change({action:'status',value})}>{label}</button>)}</div></fieldset>
        {(error || readError) && <p className="error" role="alert">{error || 'Queue data is temporarily unavailable.'}</p>}
        <div className="staff-foot">
          <span role="status"><Clock3 size={15}/> {updated ? 'Saved · ' : ''}{timestamp ? 'Updated at ' + timestamp + ' IST' : 'Awaiting update'}</span>
          <a className="open-student" href="/" target="_blank" rel="noreferrer">Open student board <ArrowUpRight size={15}/></a>
        </div>
      </section>}
      <div className="page-meta"><span><i/>{demoMode || sitesMode ? 'DEMO OFFICE' : 'COLLEGE ADMIN OFFICE'}</span>{(demoMode || sitesMode) && <span>Synthetic queue data</span>}</div>
    </main>
    <footer><div><span>QueueCheck<span className="brand-dot">.</span></span><span>College Admin Office</span></div></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
