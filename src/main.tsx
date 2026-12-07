import { type FormEvent, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, AlertTriangle, Building2, Clock3, DoorOpen, Eye, EyeOff, Info, LockKeyhole, Minus, Plus, UsersRound } from 'lucide-react';
import { type Change, type Queue, type Status, createStaffAccount, demoMode, QueueRequestError, readQueue, readStaffSession, signInStaff, signOutStaff, sitesMode, statuses, subscribe, supabase, updateQueue } from './queue';
import './style.css';

const staffPage = location.pathname.replace(/\/$/, '') === '/staff' || location.hash === '#staff';
const staleAfter = 15 * 60_000;
const ownerSignInPath = '/signin-with-chatgpt?return_to=%2Fstaff%2F';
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
  const [staffId, setStaffId] = useState('');
  const [canManage, setCanManage] = useState(false);
  const [setup, setSetup] = useState(false);
  const [formId, setFormId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [showPassword, setShowPassword] = useState(false);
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
        if (active) {
          setAccess(session.staffId ? 'staff' : 'guest');
          setStaffId(session.staffId ?? '');
          setCanManage(session.canManage);
        }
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
  async function submitStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = String(fields.get('staffId') ?? '').trim();
    const password = String(fields.get('password') ?? '');
    setError('');
    setFeedback('');
    setBusy(true);
    try {
      if (sitesMode && setup) {
        const account = await createStaffAccount(id, password);
        setFeedback('Staff account created.');
        setFormId(account.staffId);
        setSetup(false);
      } else if (sitesMode) {
        const session = await signInStaff(id, password);
        setStaffId(session.staffId);
        setAccess('staff');
      } else if (supabase) {
        const domain = import.meta.env.VITE_STAFF_EMAIL_DOMAIN;
        const email = id.includes('@') || !domain ? id : id + '@' + domain;
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        sessionStorage.setItem('queuecheck.demo.staff', '1');
        setAccess('staff');
      }
      setShowPassword(false);
    } catch (cause) {
      const status = cause instanceof QueueRequestError ? cause.status : null;
      if (setup) {
        setError(status === 409 ? 'This staff ID already exists.' : 'Could not create the account. Check the details and try again.');
      } else {
        setError(status === 429 ? 'Too many attempts. Try again in a few minutes.' :
          status && status >= 500 ? 'Sign-in is temporarily unavailable.' : 'Check your staff ID and password.');
      }
    } finally { setBusy(false); }
  }
  async function signOut() {
    setError('');
    setBusy(true);
    try {
      if (sitesMode) await signOutStaff();
      else if (supabase) {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
      } else sessionStorage.removeItem('queuecheck.demo.staff');
      setStaffId('');
      setFeedback('');
      setAccess('guest');
    } catch { setError('Could not sign out. Please try again.'); }
    finally { setBusy(false); }
  }
  function toggleSetup() {
    setSetup(!setup);
    setFormId('');
    setShowPassword(false);
    setError('');
    setFeedback('');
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
  const demo = demoMode || sitesMode;
  const dashboard = access === 'staff' && !setup;
  const title = !staffPage ? 'College Admin Office' : setup ? 'Create a staff account' : dashboard ? 'Staff dashboard' : 'Staff sign-in';
  return <div className="shell">
    <header><div className="header-inner">
      <a className="brand" href="/"><span className="brand-icon"><Activity size={22}/></span>QueueCheck<span className="brand-dot">.</span></a>
      <nav aria-label="Queue views">
        <a aria-current={!staffPage ? 'page' : undefined} href="/"><UsersRound size={16}/> Student view</a>
        <a aria-current={staffPage ? 'page' : undefined} href="/staff/"><LockKeyhole size={15}/> Staff view</a>
      </nav>
    </div></header>
    <main>
      <div className="page-heading">
        <div className="eyebrow"><Building2 size={16}/> {staffPage ? 'College Admin Office' : 'Campus services'}</div>
        <h1>{title}</h1>
        {!staffPage && <p>Check the queue before you head over.</p>}
      </div>
      {!staffPage && <>
        <section className="board" aria-label="Queue status">
          <div className="board-main" aria-live="polite">
            <span className="case"><UsersRound size={17}/> Current queue</span>
            <strong>{queue?.count ?? '–'}</strong>
            <span className="waiting">{queue?.count === 1 ? 'person waiting' : 'people waiting'}</span>
          </div>
          <div className="board-details">
            <div className="detail"><span><DoorOpen size={16}/> Counter 1</span>{status ? <span className={'status '+status}><i/>{statuses[status]}</span> : <span>Checking status…</span>}</div>
            <div className="detail"><span><Clock3 size={16}/> Last updated</span><b>{timestamp ? timestamp + ' IST' : 'Awaiting update'}</b></div>
          </div>
        </section>
        {(readError || stale) && <div className="notice warning" role="status"><AlertTriangle size={19}/>{stale || queue ? 'Queue status may be out of date.' : 'Queue status is temporarily unavailable.'}</div>}
        <div className="notice"><span className="note-icon"><Info size={19}/></span><div><b>Office note</b><p>Counter 1 is handling all requests today.</p></div></div>
      </>}
      {staffPage && access === 'checking' && <section className="panel" role="status">Checking staff access…</section>}
      {staffPage && access === 'unavailable' && <section className="panel signin">
        <h2>Staff sign-in unavailable</h2><p>QueueCheck could not check your account.</p>
        <button className="secondary" onClick={() => { setAccess('checking'); setSessionAttempt(value => value + 1); }}>Try again</button>
      </section>}
      {staffPage && access === 'denied' && <section className="panel signin">
        <h2>Staff access required</h2><p>Sign in with an account authorized to manage this queue.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="secondary" onClick={signOut}>Sign out</button>
      </section>}
      {staffPage && (access === 'guest' || setup) && <div className="auth-layout">
        <aside className="auth-aside"><span className="auth-icon"><LockKeyhole size={23}/></span>
          <div><h2>Queue management</h2><p>Update the waiting count and counter status from the staff dashboard.</p></div>
        </aside>
        <form key={setup ? 'setup' : 'signin'} onSubmit={submitStaff} className="panel signin">
          <h2>{setup ? 'Account details' : demoMode ? 'Demo staff access' : 'Sign in to QueueCheck'}</h2>
          {demoMode ? <p>Use the demo dashboard to update the sample queue in this browser.</p> : <>
            <label>Staff ID<input name="staffId" value={formId} onChange={event => setFormId(event.target.value)}
              autoComplete={setup ? 'off' : 'username'} autoCapitalize="none" spellCheck={false}
              maxLength={sitesMode ? 32 : 254} pattern={setup ? '[A-Za-z0-9][A-Za-z0-9_\-]{2,31}' : undefined}
              placeholder={sitesMode ? 'e.g. admin01' : 'Staff ID or email'} required/></label>
            <label>Password
              <span className="password-field"><input name="password" type={showPassword ? 'text' : 'password'}
                autoComplete={setup ? 'new-password' : 'current-password'} minLength={setup ? 12 : undefined}
                maxLength={sitesMode ? 128 : undefined} required/>
                <button className="password-toggle" type="button" aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
              </span>
            </label>
            {setup && <p className="form-hint">Use 3–32 letters, numbers, hyphens, or underscores for the ID and at least 12 characters for the password.</p>}
          </>}
          {error && <p role="alert" className="error">{error}</p>}
          {feedback && <p role="status" className="confirmation">{feedback}</p>}
          <button className="primary" disabled={busy}>{setup ? 'Create account' : demoMode ? 'Enter demo dashboard' : 'Sign in'}</button>
          {canManage && <button type="button" className="text-button" onClick={toggleSetup} disabled={busy}>
            {setup ? (access === 'staff' ? 'Back to dashboard' : 'Back to sign-in') : 'Set up a staff account'}
          </button>}
          {sitesMode && !canManage && <a className="owner-link" href={ownerSignInPath} target="_top">Owner sign-in for account setup</a>}
        </form>
      </div>}
      {staffPage && dashboard && <section className="panel dashboard">
        <div className="panel-title"><div><h2>Counter 1</h2>{staffId && <p>Signed in as {staffId}</p>}</div><button className="secondary" onClick={signOut} disabled={busy}>Sign out</button></div>
        <div className="controls"><button className="secondary square" aria-label="Decrease queue by one" disabled={busy || !queue?.count} onClick={() => change({action:'delta',value:-1})}><Minus size={22}/></button><div aria-live="polite"><strong>{queue?.count ?? '–'}</strong><small>{queue?.count === 1 ? 'person waiting' : 'people waiting'}</small></div><button className="primary square" aria-label="Increase queue by one" disabled={busy || !queue || queue.count >= 999} onClick={() => change({action:'delta',value:1})}><Plus size={22}/></button></div>
        <form className="set" onSubmit={event => { event.preventDefault(); if (count !== '') void change({action:'set', value:Number(count)}); }}><label>Queue count<input type="number" min="0" max="999" step="1" required value={count} onChange={event => setCount(event.target.value)}/></label><button className="primary" disabled={busy || !queue || count === ''}>Set count</button></form>
        <fieldset><legend>Counter status</legend><div className="status-options">{(Object.entries(statuses) as [Status,string][]).map(([value,label]) => <button key={value} className="secondary" aria-pressed={status===value} disabled={busy || !queue} onClick={() => change({action:'status',value})}>{label}</button>)}</div></fieldset>
        {(error || readError) && <p className="error" role="alert">{error || 'Queue data is temporarily unavailable.'}</p>}
        {feedback && <p role="status" className="confirmation">{feedback}</p>}
        <div className="staff-foot">
          <span role="status"><Clock3 size={15}/> {updated ? 'Saved · ' : ''}{timestamp ? 'Updated at ' + timestamp + ' IST' : 'Awaiting update'}</span>
          {canManage && <button className="text-button" onClick={toggleSetup} disabled={busy}>Set up a staff account</button>}
        </div>
      </section>}
      {demo && <div className="page-meta"><span>Demo office</span><span>Synthetic queue data</span></div>}
    </main>
    <footer><div><span>QueueCheck<span className="brand-dot">.</span></span><span>College Admin Office</span></div></footer>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
