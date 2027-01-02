import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { auth, useAuth } from '../state/auth';
import { useApi } from './api';
import { BulletinBoard } from './bulletinBoard';
import { Brand } from './menus';
import { Icon } from './icons';
import { IdHead, useTap } from './idCard';
import { TOUCH } from './touch';

interface GoogleId {
  initialize(o: { client_id: string; callback: (r: { credential: string }) => void }): void;
  renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  disableAutoSelect(): void;
}
const gis = (): GoogleId | undefined =>
  (window as unknown as { google?: { accounts?: { id?: GoogleId } } }).google?.accounts?.id;

let gisLoading: Promise<boolean> | null = null;
/** Loads Google Identity Services once; resolves false when it is blocked or offline. */
function loadGis(): Promise<boolean> {
  if (gis()) return Promise.resolve(true);
  gisLoading ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve(!!gis());
    s.onerror = () => { gisLoading = null; resolve(false); };
    document.head.append(s);
  });
  return gisLoading;
}

/** Google's own button (Google requires its button for sign-in), sized to its slot. */
function GoogleButton({ text, onCredential }: { text: 'signin_with' | 'signup_with' | 'continue_with'; onCredential: (t: string) => void }): ReactNode {
  const clientId = useAuth((s) => s.googleClientId);
  const box = useRef<HTMLDivElement>(null);
  const cb = useRef(onCredential);
  cb.current = onCredential;
  const [state, setState] = useState<'loading' | 'ready' | 'blocked'>('loading');
  useEffect(() => {
    if (!clientId) return;
    let live = true;
    void loadGis().then((ok) => {
      const id = gis();
      const el = box.current;
      if (!live) return;
      if (!ok || !id || !el) { setState('blocked'); return; }
      id.initialize({ client_id: clientId, callback: (r) => cb.current(r.credential) });
      el.replaceChildren();
      const width = Math.max(200, Math.min(400, Math.floor(el.clientWidth)));
      id.renderButton(el, { theme: 'outline', size: 'large', shape: 'pill', text, locale: 'zh-TW', width });
      setState('ready');
    });
    return () => { live = false; };
  }, [clientId, text]);
  if (!clientId) return <p className="login-note">伺服器尚未設定 Google 登入</p>;
  return (
    <div className="google-slot">
      <div ref={box} className="google-box" />
      {state === 'loading' && <p className="login-note">正在載入 Google 登入…</p>}
      {state === 'blocked' && <p className="login-note">Google 登入元件載入失敗</p>}
    </div>
  );
}

type Tab = 'login' | 'register';

/** One line of the student card to fill in (phones); a password can be shown with the eye. */
function IdField({ label, value, onChange, secret, last, ...rest }: {
  label: string; value: string; onChange: (v: string) => void; secret?: boolean; last?: boolean;
  autoComplete: string; maxLength: number; placeholder?: string; inputMode?: 'email';
}): ReactNode {
  const [shown, setShown] = useState(false);
  return (
    <label className={`idf${secret ? ' secret' : ''}`}>
      <span>{label}</span>
      <input {...rest} type={secret && !shown ? 'password' : 'text'} value={value} enterKeyHint={last ? 'go' : 'next'}
        autoCapitalize="none" autoCorrect="off" spellCheck={false}
        onChange={(e) => { onChange(e.currentTarget.value); auth.setError(''); }}
        onKeyDown={(e) => {
          // 下一個 on the phone's keyboard goes to the next line; on the last one it sends the form.
          if (last || e.key !== 'Enter' || e.nativeEvent.isComposing) return;
          e.preventDefault();
          const all = [...(e.currentTarget.form?.querySelectorAll('input') ?? [])];
          all[all.indexOf(e.currentTarget) + 1]?.focus();
        }} />
      {secret && (
        <button type="button" className={`idf-eye${shown ? ' on' : ''}`} aria-label={shown ? '隱藏密碼' : '顯示密碼'}
          onPointerDown={(e) => e.preventDefault()} /* the field keeps the keyboard */ onClick={() => setShown(!shown)}>
          <Icon name="eye" size={30} />
        </button>
      )}
    </label>
  );
}

export function LoginScreen(): ReactNode {
  const ui = useApi();
  const tap = useTap();
  const { busy, error, emailTaken, serverUp, upgrading, user } = useAuth((s) => s);
  const [tab, setTab] = useState<Tab>(upgrading ? 'register' : 'login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newName, setNewName] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPass2, setNewPass2] = useState('');
  const [email, setEmail] = useState('');

  const switchTab = (t: Tab): void => {
    ui.click();
    setTab(t);
    auth.setError('');
  };
  const onLogin = (e: FormEvent): void => {
    e.preventDefault();
    if (!username.trim() || !password) { auth.setError('請輸入使用者名稱和密碼'); return; }
    ui.click();
    void auth.login(username, password);
  };
  const onRegister = (e: FormEvent): void => {
    e.preventDefault();
    if (!/^[A-Za-z0-9_]{3,20}$/.test(newName)) { auth.setError('使用者名稱需為 3–20 個英文、數字或底線'); return; }
    if (/^guest_/i.test(newName)) { auth.setError('使用者名稱不能以 guest_ 開頭'); return; }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { auth.setError('電子郵件格式不正確'); return; }
    if (newPass.length < 8) { auth.setError('密碼至少需要 8 個字元'); return; }
    if (newPass !== newPass2) { auth.setError('兩次輸入的密碼不一樣'); return; }
    ui.click();
    void auth.register(newName, newPass, email.trim() || undefined);
  };
  const onGoogle = (token: string): void => { void auth.google(token); };

  const taken = emailTaken && (
    <div className="login-taken" role="alertdialog" aria-modal="true" aria-labelledby="login-taken-title" onKeyDown={(e) => { if (e.key === 'Escape') auth.closeEmailTaken(); }}>
      <div className="login-taken-card">
        <h2 id="login-taken-title">這個電子郵件已經有帳號</h2>
        <p>{emailTaken}。</p>
        <button className="btn primary" autoFocus onClick={() => { ui.click(); auth.closeEmailTaken(); }}>知道了</button>
      </div>
    </div>
  );

  if (TOUCH) {
    const guest = <button className="idb yellow" disabled={busy} onClick={() => { tap(); void auth.guest(); }}><Icon name="play" size={28} />訪客登入</button>;
    return (
      <div className="idl">
        {!serverUp ? (
          <>
            <section className="idc">
              <IdHead />
              <div className="idc-offline">
                <h2>連不上伺服器</h2>
                <p>可以重試，或先離線遊玩。離線的進度只存在這個瀏覽器，下次登入時會同步到帳號。</p>
              </div>
            </section>
            <div className="idl-menu">
              <button className="idb green" onClick={() => { tap(); void auth.init(); }}>重新連線</button>
              <button className="idb" onClick={() => { tap(); auth.playOffline(); }}>離線遊玩</button>
            </div>
          </>
        ) : tab === 'login' && !upgrading ? (
          <>
            <section className="idc" aria-label="登入">
              <IdHead />
              <form className="idc-form" onSubmit={onLogin}>
                <div className="idc-cols">
                  <span className="idc-photo" aria-hidden>?</span>
                  <div className="idc-fields">
                    <IdField label="使用者名稱" value={username} onChange={setUsername} autoComplete="username" maxLength={32} />
                    <IdField label="密碼" secret last value={password} onChange={setPassword} autoComplete="current-password" maxLength={128} />
                  </div>
                </div>
                <p className="idc-error" role="alert">{error}</p>
                <button className="idb green" type="submit" disabled={busy}>{busy ? '登入中…' : '登入'}</button>
              </form>
            </section>
            <div className="idl-menu">
              <h2>還沒有學生證？</h2>
              <div className='idl-menu-layout'>
              {guest}
              <button className="idb" onClick={() => { tap(); setTab('register'); auth.setError(''); }}>註冊學生證</button>
              </div>
              <GoogleButton key="in" text="signin_with" onCredential={onGoogle} />
              <p>訪客之後再註冊，進度也會保留</p>
            </div>
          </>
        ) : (
          <>
            <section className="idc" aria-label="註冊">
              <IdHead note="新生註冊" />
              <form className="idc-form" onSubmit={onRegister}>
                <div className="idc-fields two">
                  <IdField label="使用者名稱" value={newName} onChange={setNewName} autoComplete="username" maxLength={20} placeholder="3–20 個英文或數字" />
                  <IdField label="電子郵件（選填）" value={email} onChange={setEmail} autoComplete="email" inputMode="email" maxLength={255} placeholder="name@example.com" />
                  <IdField label="密碼" secret value={newPass} onChange={setNewPass} autoComplete="new-password" maxLength={128} placeholder="至少 8 個字元" />
                  <IdField label="確認密碼" secret last value={newPass2} onChange={setNewPass2} autoComplete="new-password" maxLength={128} placeholder="再輸入一次" />
                </div>
                <p className="idc-error" role="alert">{error}</p>
                <button className="idb green" type="submit" disabled={busy}>{busy ? '建立中…' : upgrading ? '註冊並保留進度' : '建立帳號'}</button>
              </form>
            </section>
            <div className="idl-menu">
              <h2>{upgrading ? '註冊帳號並保留進度' : '也可以這樣開始'}</h2>
              <GoogleButton key="up" text="signup_with" onCredential={onGoogle} />
              {upgrading ? (
                <>
                  <button className="idb" onClick={() => { tap(); auth.cancelUpgrade(); }}>先不要，回大廳</button>
                  <p>{user?.display_name ?? '訪客'}目前的進度會直接移到新帳號</p>
                </>
              ) : (
                <>
                  {guest}
                  <button className="idb" onClick={() => { tap(); setTab('login'); auth.setError(''); }}>已經有帳號，回登入</button>
                </>
              )}
            </div>
          </>
        )}
        {taken}
        <BulletinBoard tap={tap} launcher={false} />
      </div>
    );
  }

  return (
    <div className="login-screen">
      <section className="login-card" aria-label="登入">
        <div className="login-hero">
          <Brand />
          <p className="tagline">走進校園，開始你的大學第一天</p>
          <ul className="login-perks">
            <li><Icon name="cloud" /> 進度存在帳號，換電腦也能繼續</li>
            <li><Icon name="bag" /> 背包、最佳紀錄、重生點跟著你走</li>
            <li><Icon name="bike" /> 先用訪客玩，之後再註冊也能保留進度</li>
          </ul>
        </div>

        <div className="login-form">
          {!serverUp ? (
            <div className="login-offline">
              <h2>連不上伺服器</h2>
              <p>帳號功能需要後端伺服器。你可以重試，或先離線遊玩（進度只存在這個瀏覽器，下次登入時會同步到帳號）。</p>
              <button className="btn primary" onClick={() => { ui.click(); void auth.init(); }}>重新連線</button>
              <button className="btn" onClick={() => { ui.click(); auth.playOffline(); }}>離線遊玩</button>
            </div>
          ) : (
            <>
              {upgrading ? (
                <div className="login-upgrade-head">
                  <h2>註冊帳號並保留進度</h2>
                  <p>{user?.display_name ?? '訪客'}目前的進度會直接移到新帳號。</p>
                </div>
              ) : (
                <div className="login-tabs" role="tablist">
                  <button role="tab" aria-selected={tab === 'login'} className={tab === 'login' ? 'on' : ''} onClick={() => switchTab('login')}>登入</button>
                  <button role="tab" aria-selected={tab === 'register'} className={tab === 'register' ? 'on' : ''} onClick={() => switchTab('register')}>註冊</button>
                </div>
              )}

              {tab === 'login' && !upgrading ? (
                <form className="login-fields" onSubmit={onLogin}>
                  <label>
                    <span>使用者名稱</span>
                    <input value={username} onChange={(e) => setUsername(e.currentTarget.value)} autoComplete="username" autoFocus maxLength={32} />
                  </label>
                  <label>
                    <span>密碼</span>
                    <input type="password" value={password} onChange={(e) => setPassword(e.currentTarget.value)} autoComplete="current-password" maxLength={128} />
                  </label>
                  <button className="btn primary" type="submit" disabled={busy}>{busy ? '登入中…' : '登入'}</button>
                </form>
              ) : (
                <form className="login-fields" onSubmit={onRegister}>
                  <label>
                    <span>使用者名稱</span>
                    <input value={newName} onChange={(e) => setNewName(e.currentTarget.value)} autoComplete="username" autoFocus maxLength={20} placeholder="3–20 個英文、數字或底線" />
                  </label>
                  <label>
                    <span>電子郵件（選填）</span>
                    <input type="text" inputMode="email" value={email} onChange={(e) => setEmail(e.currentTarget.value)} autoComplete="email" maxLength={255} placeholder="name@example.com" />
                  </label>
                  <div className="login-pair">
                    <label>
                      <span>密碼</span>
                      <input type="password" value={newPass} onChange={(e) => setNewPass(e.currentTarget.value)} autoComplete="new-password" maxLength={128} placeholder="至少 8 個字元" />
                    </label>
                    <label>
                      <span>確認密碼</span>
                      <input type="password" value={newPass2} onChange={(e) => setNewPass2(e.currentTarget.value)} autoComplete="new-password" maxLength={128} />
                    </label>
                  </div>
                  <button className="btn primary" type="submit" disabled={busy}>{busy ? '建立中…' : upgrading ? '註冊並保留進度' : '建立帳號'}</button>
                </form>
              )}

              <div className="login-or"><span>{tab === 'login' && !upgrading ? '或' : '或用 Google 帳號直接註冊'}</span></div>
              <div className="login-alt">
                <GoogleButton text={tab === 'login' && !upgrading ? 'signin_with' : 'signup_with'} onCredential={onGoogle} />
                {!upgrading && (
                  <button className="btn guest" onClick={() => { ui.click(); void auth.guest(); }} disabled={busy}>
                    以訪客身分遊玩
                  </button>
                )}
              </div>

              {upgrading && <button className="btn link" onClick={() => { ui.click(); auth.cancelUpgrade(); }}>先不要，回主選單</button>}
            </>
          )}
          <p className="login-error" role="alert">{error}</p>
        </div>
      </section>
      {taken}
      <BulletinBoard tap={ui.click} launcher={false} />
      <p className="title-credit">核心原型 v0.7 · 國立雲林科技大學校園 · 地圖資料 © OpenStreetMap contributors · <a href="/about.html" target="_blank" rel="noopener">遊戲介紹</a></p>
    </div>
  );
}
