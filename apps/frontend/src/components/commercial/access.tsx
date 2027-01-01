'use client';

import React, { useState } from 'react';
import { useFetch } from '@postral/helpers/utils/custom.fetch';
import styles from './access.module.css';

type AccessProps = {
  mode: 'register' | 'login' | 'activate';
  code?: string;
  ar?: boolean;
  termsUrl?: string;
  privacyUrl?: string;
};

// A small companion to the coastal illustration on the public site.
function Coast() {
  return (
    <svg className={styles.coast} viewBox="0 0 440 390" aria-hidden="true">
      <defs>
        <linearGradient id="postral-sky" x2="0" y2="1">
          <stop stopColor="#fa986f" />
          <stop offset="1" stopColor="#ffe3ad" />
        </linearGradient>
      </defs>
      <path fill="url(#postral-sky)" d="M0 0h440v250H0z" />
      <circle cx="272" cy="166" r="92" fill="#fff3c5" />
      <path fill="#e78260" d="M0 125Q80 118 157 169T362 151L440 98V238H0Z" />
      <path fill="#28756d" d="M0 87L85 127L143 184L231 220H0ZM440 133L380 177L315 220H440Z" />
      <path fill="#123435" d="M0 148L120 220H0ZM440 180L339 220H440Z" />
      <path fill="#79b29d" d="M0 220H440V390H0Z" />
      <path fill="#fff1b1" d="M204 225h125l-68 4 52 4H194l61-4ZM228 240h100l-63 6 54 2H194l83-5ZM190 261h130l-44 7-67-3ZM232 284h67l-34 5ZM274 301l34 4-48 2Z" />
      <path fill="#18625c" d="M0 251Q109 275 185 348Q315 347 440 243V390H0Z" />
      <path fill="#113536" d="M0 284Q96 309 151 350Q272 313 440 329V390H0Z" />
      <path fill="#c5fa8a" d="M28 390Q1 292 35 225Q70 298 28 390Q60 267 148 259Q101 354 28 390Q86 326 181 337Q123 394 28 390M433 390Q345 394 302 340Q394 338 433 390Q359 311 365 271Q433 311 433 390" />
      <path fill="#113536" d="M61 63q19-3 30 10 13-19 39-22-25 10-36 35-12-15-33-23M142 103q15-3 22 8 9-14 30-16-18 8-27 26-8-11-25-18" />
    </svg>
  );
}

export function CloudAccess({ mode, ar = false, code, termsUrl, privacyUrl }: AccessProps) {
  const request = useFetch();
  const [ready,setReady] = useState(false);
  React.useEffect(()=>setReady(true),[]);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<'inbox' | 'active'>();
  const [error, setError] = useState('');
  const [resend, setResend] = useState(false);
  const [visible, setVisible] = useState(false);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const registering = mode === 'register';
  const activating = mode === 'activate';
  const signIn = t('Sign in', 'تسجيل الدخول');
  const create = t('Create account', 'إنشاء حساب');
  const activate = t('Activate account', 'تفعيل الحساب');
  const unavailable = t('Unable to continue. Please try again.', 'تعذّرت المتابعة. حاول مرة أخرى.');
  const expired = t('This link is invalid or has already been used.', 'هذا الرابط غير صالح أو سبق استخدامه.');
  const resendLink = <a href="/auth/activate" rel="noreferrer">
    {t('Request another activation email', 'طلب رسالة تفعيل جديدة')}
  </a>;

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError('');
    setResend(false);
    const fields = new FormData(event.currentTarget);
    const company = String(fields.get('company') || '').trim();
    if (registering && Array.from(company).length < 3) {
      setError(t('Enter at least 3 characters for your organization.', 'أدخل ثلاثة أحرف على الأقل لاسم المؤسسة.'));
      return;
    }
    if (activating && !code) {
      setError(expired);
      setResend(true);
      return;
    }
    setPending(true);
    try {
      const body = activating ? { code } : {
        provider: 'LOCAL',
        email: String(fields.get('email')).trim().toLowerCase(),
        password: fields.get('password'),
        ...(registering ? { company } : {}),
      };
      const response = await request('/auth/' + mode, {
        method: 'POST',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'x-postral-action': 'access' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        // The controller can return plain text or an internal failure. Only show known messages.
        const reason = await response.text();
        if (reason === 'Email already exists') {
          setError(t('An account with this email already exists. Sign in instead.', 'يوجد حساب بهذا البريد الإلكتروني. سجّل الدخول للمتابعة.'));
        } else if (reason === 'User is not activated') {
          setError(t('Activate your account using the link in your email.', 'فعّل حسابك عبر الرابط في بريدك الإلكتروني.'));
          setResend(true);
        } else if (reason === 'Registration is disabled') {
          setError(t('Registration is disabled.', 'التسجيل غير متاح.'));
        } else if (reason === 'Invalid user name or password') {
          setError(t('Incorrect email or password. Try again.', 'البريد الإلكتروني أو كلمة المرور غير صحيحة. حاول مرة أخرى.'));
        } else if (response.status === 429) {
          setError(t('Too many attempts. Please wait and try again.', 'محاولات كثيرة. انتظر قليلًا ثم حاول مرة أخرى.'));
        } else if (response.status === 400 && !activating) {
          setError(t('Check your email address and password, then try again.', 'تحقق من البريد الإلكتروني وكلمة المرور ثم حاول مرة أخرى.'));
        } else {
          setError(unavailable);
        }
        return;
      }
      const data = await response.json();
      if (activating && data.can === true) {
        // Nest already issued the session cookie with this response.
        setResult('active');
      } else if (activating && data.can === false) {
        setError(expired);
        setResend(true);
      } else if (registering && data.activate === true) {
        setResult('inbox');
      } else if ((registering && data.register === true) || (mode === 'login' && data.login === true)) {
        window.location.replace('/billing');
      } else {
        setError(unavailable);
      }
    } catch {
      setError(unavailable);
    } finally {
      setPending(false);
    }
  }

  return (
    <main className={styles.access} dir={ar ? 'rtl' : 'ltr'} lang={ar ? 'ar' : 'en'}>
      <div className={styles.sheet}>
        <div className={styles.cover}>
          <div className={styles.brand}>
            <bdi dir="ltr">
              <svg width="36" height="36" viewBox="0 0 96 96" aria-hidden="true">
                <path fill="#c5fa8a" d="M20 24a6 6 0 0 1 6-6h28a24 24 0 1 1 0 48H40l-17 14a2 2 0 0 1-3-2V52h34a10 10 0 1 0 0-20H20z" />
                <path fill="#fff" d="M20 38h34a4 4 0 0 1 0 8H20z" />
              </svg>
              Postral
            </bdi>
            <span>{t('Cloud preview', 'المعاينة السحابية')}</span>
          </div>
          <Coast />
        </div>
        <div className={styles.panel}>
          {result ? (
            <div role="status" data-testid="success" className={styles.success}>
              <h1>{result === 'active' ? t('Account activated', 'تم تفعيل الحساب') : t('Check your email', 'تحقق من بريدك الإلكتروني')}</h1>
              {result === 'active' ? (
                <>
                  <p>{t('You’re signed in. You can now set up your workspace.', 'تم تسجيل دخولك. يمكنك الآن إعداد مساحة عملك.')}</p>
                  <a data-testid="continue" className={styles.primary} rel="noreferrer" href="/billing">
                    {t('Continue to your organization', 'المتابعة إلى مؤسستك')}
                  </a>
                </>
              ) : (
                <>
                  <p>{t('Open the activation link we sent to finish creating your account. Check your spam folder if it hasn’t arrived.', 'افتح رابط التفعيل الذي أرسلناه لإكمال إنشاء حسابك. تحقق من مجلد الرسائل غير المرغوب فيها إذا لم تجده.')}</p>
                  {resendLink}
                  <a href="/auth/login">{signIn}</a>
                </>
              )}
            </div>
          ) : (
            <>
              <h1>{registering ? t('Create your account', 'أنشئ حسابك') : activating ? t('Activate your account', 'فعّل حسابك') : signIn}</h1>
              <p>{registering
                ? t('Use test data for this preview. Creating an account won’t start a trial or charge you.', 'استخدم بيانات اختبار لهذه المعاينة. لن يبدأ الاشتراك التجريبي ولن تُحصّل رسوم عند إنشاء الحساب.')
                : activating
                ? t('Confirm your email to activate your account and sign in on this device.', 'أكّد بريدك الإلكتروني لتفعيل حسابك وتسجيل الدخول على هذا الجهاز.')
                : t('Use your Postral email to open your organization.', 'استخدم بريد حسابك في Postral للدخول إلى مؤسستك.')}</p>
              <form method="post" onSubmit={submit} aria-busy={pending}>
                {!activating && (
                  <>
                    {registering && <label>
                      {t('Organization name', 'اسم المؤسسة')}
                      <input required name="company" data-testid="company" autoComplete="organization" minLength={3} maxLength={128} dir="auto" />
                    </label>}
                    <label>
                      {t('Email address', 'البريد الإلكتروني')}
                      <input required type="email" name="email" data-testid="email" autoComplete="email" />
                    </label>
                    <div>
                      <div className={styles.row}>
                        <label htmlFor="access-password">{t('Password', 'كلمة المرور')}</label>
                        {!registering && <a data-testid="forgot" href="/auth/forgot">{t('Forgot password?', 'نسيت كلمة المرور؟')}</a>}
                      </div>
                      <div className={styles.password}>
                        <input id="access-password" name="password" required type={visible ? 'text' : 'password'}
                          data-testid="password" minLength={3} maxLength={registering ? 64 : undefined}
                          autoComplete={registering ? 'new-password' : 'current-password'} />
                        <button type="button" aria-controls="access-password" onClick={() => setVisible(!visible)}>
                          {visible ? t('Hide', 'إخفاء') : t('Show', 'إظهار')}
                        </button>
                      </div>
                    </div>
                  </>
                )}
                {registering && termsUrl && privacyUrl && <small>
                  {t('By registering, you agree to the ', 'بالتسجيل، توافق على ')}
                  <a href={termsUrl} rel="noreferrer">{t('Terms of Service', 'شروط الخدمة')}</a>
                  {t(' and ', ' و')}
                  <a href={privacyUrl} rel="noreferrer">{t('Privacy Policy', 'سياسة الخصوصية')}</a>
                </small>}
                {error && <div data-testid="alert" role="alert">{error} {resend && resendLink}</div>}
                <button className={styles.primary} disabled={!ready || pending} data-testid={activating ? 'activate' : 'submit'} type="submit">
                  {pending ? t('Please wait…', 'يرجى الانتظار…') : activating ? activate : registering ? create : signIn}
                </button>
              </form>
              <div className={styles.options}>
                {!activating && <a href={registering ? '/auth?screen=standard' : '/auth/login?screen=standard'}>
                  {t('Continue with another provider', 'المتابعة عبر مزوّد آخر')}
                </a>}
                <div>
                  {registering || activating ? t('Already have an account?', 'لديك حساب بالفعل؟') : t('New to Postral?', 'جديد في Postral؟')}{' '}
                  <a href={registering || activating ? '/auth/login' : '/auth'} rel="noreferrer">
                    {registering || activating ? signIn : create}
                  </a>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export function CloudRecovery({ code, ar=false }: { code?:string; ar?:boolean }) {
  const request=useFetch();
  const pending=React.useRef<AbortController | null>(null);
  const [ready,setReady]=useState(false);
  React.useEffect(()=>setReady(true),[]);
  const [busy,setBusy]=useState(false);
  const [done,setDone]=useState(false);
  const [error,setError]=useState('');
  const t=(en:string,arabic:string)=>ar?arabic:en;
  const signIn=t('Sign in','تسجيل الدخول');
  React.useEffect(()=>()=>pending.current?.abort(),[]);
  async function submit(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current || done) return;
    const fields=new FormData(event.currentTarget);
    const password=String(fields.get('password')||'');
    const repeatPassword=String(fields.get('repeatPassword')||'');
    if(code && (password!==repeatPassword || password.length<8 || new TextEncoder().encode(password).length>72)){
      setError(t('Use matching passwords with at least 8 characters and at most 72 bytes.',
        'أدخل كلمتي مرور متطابقتين من ٨ أحرف على الأقل وبحد أقصى ٧٢ بايت.'));
      return;
    }
    const op=new AbortController();
    pending.current=op;
    setBusy(true);
    setError('');
    try {
      const response=await request(code?'/auth/forgot-return':'/auth/forgot',{
        method:'POST', cache:'no-store',signal:op.signal,referrerPolicy:'no-referrer',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify(code?{token:code,password,repeatPassword}:{email:String(fields.get('email')).trim()}),
      });
      if(!response.ok) throw Error();
      const result=await response.json();
      if(op.signal.aborted) return;
      if(code && result?.reset!==true){
        setError(t('This link is invalid or expired. Request a new one.',
          'هذا الرابط غير صالح أو انتهت صلاحيته. اطلب رابطًا جديدًا.'));
        return;
      }
      if(!code && result?.forgot!==true) throw Error();
      setDone(true);
    } catch {
      if(!op.signal.aborted) setError(t('Could not complete the request. Please try again.',
        'تعذر إكمال الطلب. حاول مجددًا.'));
    } finally {
      pending.current=null;
      if(!op.signal.aborted) setBusy(false);
    }
  }
  return <main className={styles.access} dir={ar?'rtl':'ltr'} lang={ar?'ar':'en'}>
    <div className={styles.sheet}>
      <div className={styles.cover}>
        <div className={styles.brand}><bdi dir="ltr">Postral</bdi></div>
        <Coast />
      </div>
      <div className={styles.panel}>
        <h1>{code?t('Choose a new password','اختر كلمة مرور جديدة'):t('Reset your password','إعادة تعيين كلمة المرور')}</h1>
        {done?<p role="status" data-testid="recovery-complete">{code?
          t('Your password has changed. Sign in again on your devices.',
            'تغيرت كلمة المرور. سجّل الدخول مجددًا على أجهزتك.'):
          t('If an active password account matches this address, check your email for a link valid for 20 minutes.',
            'إذا كان البريد مرتبطًا بحساب نشط بكلمة مرور، فتحقق من بريدك للحصول على رابط صالح لمدة ٢٠ دقيقة.')}</p>:
          <form method="post" onSubmit={submit} aria-busy={busy}>
            {code?<><p>{t('Use at least 8 characters. This link works once.',
              'استخدم ٨ أحرف على الأقل. يعمل الرابط مرة واحدة.')}</p>
              <label>{t('New password','كلمة المرور الجديدة')}
                <input data-testid="reset-password" type="password" name="password" autoComplete="new-password" required minLength={8} disabled={busy}/>
              </label>
              <label>{t('Repeat new password','أعد كتابة كلمة المرور الجديدة')}
                <input data-testid="reset-confirm" type="password" name="repeatPassword" autoComplete="new-password" required minLength={8} disabled={busy}/>
              </label></>:<label>{t('Email address','البريد الإلكتروني')}
                <input data-testid="recovery-email" type="email" name="email" autoComplete="email" required disabled={busy}/>
              </label>}
            {error && <div role="alert" data-testid="recovery-error">{error}</div>}
            <button type="submit" data-testid="recovery-submit" disabled={!ready || busy} className={styles.primary}>
              {busy?t('Please wait…','يرجى الانتظار…'):code?t('Change password','تغيير كلمة المرور'):t('Send reset link','إرسال رابط إعادة التعيين')}
            </button>
          </form>}
        <div className={styles.options}>
          {code && !done && <a rel="noreferrer" href="/auth/forgot">{t('Request a new link','طلب رابط جديد')}</a>}
          <a rel="noreferrer" data-testid="recovery-login" href="/auth/login">{signIn}</a>
        </div>
      </div>
    </div>
  </main>;
}
