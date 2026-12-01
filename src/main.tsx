import { type FormEvent, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, AlertTriangle, ArrowUpRight, Building2, Clock3, Info, LockKeyhole, Minus, Plus, Radio, UsersRound } from 'lucide-react';
import { type Change, type Queue, type Status, demoMode, readQueue, statuses, subscribe, supabase, updateQueue } from './queue';
import './style.css';

const staffPage = location.pathname.replace(/\/$/, '') === '/staff' || location.hash === '#staff';
const staleAfter = 15 * 60_000;

function App() {
  const [queue, setQueue] = useState<Queue>();
  const [now, setNow] = useState(Date.now);
  const [signedIn, setSignedIn] = useState(demoMode && sessionStorage.getItem('queuecheck.demo.staff') === '1');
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
        if (active && current === request) { setQueue(next); setReadError(false); }
      } catch { if (active && current === request) setReadError(true); }
    };
    const dispose = subscribe(() => { void refresh(); });
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    const reconcile = window.setInterval(() => { void refresh(); }, 30_000);
    return () => { active = false; dispose(); clearInterval(timer); clearInterval(reconcile); };
  }, []);
  useEffect(() => {
    if (!supabase || !staffPage) return;
    const {data} = supabase.auth.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => data.subscription.unsubscribe();
  }, []);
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
        setSignedIn(true);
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
    setSignedIn(false);
  }
  async function change(change: Change) {
    setBusy(true);
    setError('');
    try {
      setQueue(await updateQueue(change));
      if (change.action === 'set') setCount('');
    } catch { setError('Could not update the queue. Check your connection and staff permissions.'); }
    finally { setBusy(false); }
  }
  const stale = queue && now - Date.parse(queue.updated_at) >= staleAfter;
  const status = queue?.status;
  const timestamp = queue && new Date(queue.updated_at).toLocaleTimeString('en-US', {hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'});
  return <div className="shell">
    <header><div className="header-inner">
      <a className="brand" href="/"><span className="brand-icon"><Activity size={20}/></span>QueueCheck<span className="brand-dot">.</span></a>
      <nav aria-label="Queue views"><a aria-current={!staffPage ? 'page' : undefined} href="/"><UsersRound size={15}/> Student view</a><a aria-current={staffPage ? 'page' : undefined} href="/staff/"><LockKeyhole size={14}/> Staff view</a></nav>
    </div></header>
    <main>
      <div className="page-heading"><div className="office-icon"><Building2 size={25}/></div>
        <div className="eyebrow">CAMPUS SERVICES <span>/</span> {staffPage ? 'STAFF' : 'QUEUE BOARD'}</div>
        <h1>{staffPage ? (signedIn ? 'Staff dashboard' : 'Staff sign-in') : 'College Admin Office'}</h1>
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
      {staffPage && !signedIn && <form onSubmit={signIn} className="panel signin">
        <h2>{demoMode ? 'Demo staff access' : 'Sign in to QueueCheck'}</h2>
        {demoMode ? <p>Use the demo dashboard to update the sample queue. Changes sync across tabs in this browser.</p> : <>
          <label>Email<input name="email" type="email" autoComplete="username" required/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required/></label></>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="primary" disabled={busy}>{demoMode ? 'Enter demo dashboard' : 'Sign in'}</button>
      </form>}
      {staffPage && signedIn && <section className="panel">
        <div className="panel-title"><h2>Counter 1</h2><button className="secondary" onClick={signOut}>Sign out</button></div>
        <div className="controls"><button className="secondary square" aria-label="Decrease queue by one" disabled={busy || !queue?.count} onClick={() => change({action:'delta',value:-1})}><Minus size={22}/></button><div aria-live="polite"><strong>{queue?.count ?? '–'}</strong><small>people waiting</small></div><button className="primary square" aria-label="Increase queue by one" disabled={busy || !queue || queue.count >= 999} onClick={() => change({action:'delta',value:1})}><Plus size={22}/></button></div>
        <form className="set" onSubmit={event => { event.preventDefault(); if (count !== '') void change({action:'set', value:Number(count)}); }}><label>Queue count<input type="number" min="0" max="999" step="1" required value={count} onChange={event => setCount(event.target.value)}/></label><button className="primary" disabled={busy || !queue || count === ''}>Set count</button></form>
        <fieldset><legend>Counter status</legend><div className="status-options">{(Object.entries(statuses) as [Status,string][]).map(([value,label]) => <button key={value} className="secondary" aria-pressed={status===value} disabled={busy || !queue} onClick={() => change({action:'status',value})}>{label}</button>)}</div></fieldset>
        {(error || readError) && <p className="error" role="alert">{error || 'Queue data is temporarily unavailable.'}</p>}
        <a className="open-student" href="/" target="_blank" rel="noreferrer">Open student board <ArrowUpRight size={15}/></a>
      </section>}
      <div className="page-meta"><span><i/>{demoMode ? 'DEMO OFFICE' : 'COLLEGE ADMIN OFFICE'}</span>{demoMode && <span>Synthetic queue data</span>}</div>
    </main>
    <footer><div><span>QueueCheck<span className="brand-dot">.</span></span><span>College Admin Office</span></div></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
