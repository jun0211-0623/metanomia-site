/* Google sign-in for the Metanomia site (Supabase Auth).
   The public header only offers sign-out for existing sessions. The test store owns its sign-in UI.
   The publishable key is meant to be public; table access is limited by RLS. */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const SUPABASE_URL = 'https://egaivnpofqzbecahgpjk.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_5f5P9THp6aVjn-FHi5Ng6g_SAwhdZa-';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true }
});

const ko = document.documentElement.lang === 'ko';
const signOutLabel = ko ? '로그아웃' : 'Sign out';

export function signInWithGoogle() {
  const next = location.pathname + location.search;
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + next }
  });
}

function render(user) {
  const right = document.querySelector('.nav__right');
  if (!right) return;
  let slot = right.querySelector('.nav__account');
  if (!user) {
    slot?.remove();
    return;
  }
  if (!slot) {
    slot = document.createElement('div');
    slot.className = 'nav__account';
    right.insertBefore(slot, right.querySelector('.nav__search'));
  }
  slot.innerHTML = '';

  const name = (user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) || user.email || '';
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'nav__avatar';
  toggle.setAttribute('aria-haspopup', 'true');
  toggle.setAttribute('aria-expanded', 'false');
  toggle.title = user.email || name;
  toggle.textContent = (name.trim()[0] || '?').toUpperCase();

  const menu = document.createElement('div');
  menu.className = 'nav__account-menu';
  const who = document.createElement('p');
  who.className = 'nav__account-email';
  who.textContent = user.email || name;
  const out = document.createElement('button');
  out.type = 'button';
  out.textContent = signOutLabel;
  out.addEventListener('click', async () => { await supabase.auth.signOut(); location.reload(); });
  menu.append(who, out);

  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = slot.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('click', () => {
    slot.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
  });
  slot.append(toggle, menu);
}

supabase.auth.onAuthStateChange((_event, session) => {
  render(session ? session.user : null);
  document.dispatchEvent(new CustomEvent('mn:auth', { detail: { session } }));
});
