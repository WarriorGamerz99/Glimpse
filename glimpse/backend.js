/* Glimpse backend layer. The app talks only to window.GlimpseBackend.
   Supports Supabase for cloud sync and Auth, with local storage fallback. */

/* CONFIG: Paste your Supabase project URL and PUBLIC (anon) key here.
   Never paste your service_role (secret) key in the frontend. */
const SUPABASE_URL = 'https://vqysggwgectzxsqjwfky.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_e0foF9VWWJ3lKLKMXQzxmg_OVgAaU5z';

const box = name => {
  try { const s = window[name]; s.setItem('_t', '1'); s.removeItem('_t'); return s; }
  catch { const m = {}; return { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
};
const local = box('localStorage'), session = box('sessionStorage');
const DB = 'glimpse.db', subs = new Set(), urls = {};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const json = (k, d) => { try { return JSON.parse(local.getItem(k)) || d; } catch { return d; } };

// --- LOCAL MODE HELPERS ---
const rows = path => Object.entries(json(DB, {}))
  .filter(([k]) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/'))
  .map(([k, v]) => ({ id: k.slice(path.length + 1), ...v }));

const writeLocal = async change => {
  const data = json(DB, {}); change(data);
  local.setItem(DB, JSON.stringify(data));
  setTimeout(emit);
};

// --- IDB MEDIA (LOCAL) ---
const idb = new Promise(res => {
  try {
    const q = indexedDB.open('glimpse-media', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('m');
    q.onsuccess = () => res(q.result); q.onerror = () => res(null);
  } catch { res(null); }
});
const req = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
async function hydrateLocal() {
  const d = await idb; if (!d) return;
  const store = () => d.transaction('m').objectStore('m');
  for (const k of await req(store().getAllKeys()))
    if (!urls[k]) urls[k] = URL.createObjectURL(await req(store().get(k)));
}

// --- SUPABASE CLIENT ---
let sb = null;
if (SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase) {
  sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
}

const emit = () => (sb ? Promise.resolve() : hydrateLocal()).then(() => subs.forEach(f => f()));
if (!sb) addEventListener('storage', e => { if (e.key === DB) emit(); });

// --- AUTH ---
const auth = {
  async signIn(emailOrId, password) {
    if (sb && password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: emailOrId, password });
      if (error) throw error;
      return data.user.id;
    }
    // Local fallback sign-in
    const id = emailOrId || uid();
    const accs = json('glimpse.accounts', []);
    if (!accs.includes(id)) local.setItem('glimpse.accounts', JSON.stringify([...accs, id]));
    session.setItem('glimpse.user', id); local.setItem('glimpse.last', id);
    return id;
  },
  async signUp(email, password, username) {
    if (sb) {
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      if (!data.user) throw new Error('Check your email for a confirmation link.');
      const id = data.user.id;
      // Create initial profile
      const { error: pErr } = await sb.from('profiles').insert({ id, username, email, uat: Date.now() });
      if (pErr) throw pErr;
      return id;
    }
    throw new Error('Supabase not configured for sign up.');
  },
  async currentUser() {
    if (sb) {
      const { data: { user} } = await sb.auth.getUser();
      if (user) return user.id;
    }
    const s = session.getItem('glimpse.user'); if (s === 'OUT') return null;
    const id = s || local.getItem('glimpse.last');
    const accs = json('glimpse.accounts', []);
    if (accs.includes(id)) { session.setItem('glimpse.user', id); return id; }
    return accs.length ? null : auth.signIn();
  },
  async signOut() {
    if (sb) await sb.auth.signOut();
    session.setItem('glimpse.user', 'OUT'); local.removeItem('glimpse.last');
  },
  async accounts() { return json('glimpse.accounts', []); }
};

// --- DATABASE ---
const db = {
  subscribe(path, cb) {
    if (sb) {
      const table = path === 'people' ? 'profiles' : path.split('/')[0];
      const fetch = async () => {
        let q = sb.from(table).select('*');
        if (path.includes('/')) {
          const [p, id, sub] = path.split('/');
          if (sub === 'msgs') q = sb.from('messages').select('*').eq('chat', id);
          else q = q.eq('id', id);
        }
        const { data } = await q;
        cb(data ? data.map(d => ({ ...d, id: d.id.toString() })) : []);
      };
      const sub = sb.channel(`public:${table}`).on('postgres_changes', { event: '*', schema: 'public', table }, fetch).subscribe();
      fetch();
      return () => sb.removeChannel(sub);
    }
    const f = () => cb(rows(path)); subs.add(f); (sb ? Promise.resolve() : hydrateLocal()).then(f);
    return () => subs.delete(f);
  },
  async set(path, doc) {
    if (sb) {
      const [table, id, sub] = path.split('/');
      let data = { ...doc }; if (id) data.id = id;
      if (table === 'people') return sb.from('profiles').upsert(data);
      if (table === 'posts') return sb.from('posts').upsert(data);
      if (table === 'comments') return sb.from('comments').upsert(data);
      if (table === 'chats') {
        if (sub === 'msgs') {
          const mid = path.split('/')[3];
          return sb.from('messages').upsert({ ...doc, id: mid, chat: id });
        }
        return sb.from('chats').upsert(data);
      }
    }
    return writeLocal(d => { d[path] = doc; });
  },
  async remove(path) {
    if (sb) {
      const [table, id, sub] = path.split('/');
      if (table === 'people') return sb.from('profiles').delete().eq('id', id);
      if (table === 'posts') return sb.from('posts').delete().eq('id', id);
      if (table === 'comments') return sb.from('comments').delete().eq('id', id);
      if (table === 'chats') {
        if (sub === 'msgs') return sb.from('messages').delete().eq('id', path.split('/')[3]);
        return sb.from('chats').delete().eq('id', id);
      }
    }
    return writeLocal(d => { delete d[path]; });
  }
};

// --- PROFILES ---
const profiles = {
  subscribe: cb => db.subscribe('people', cb),
  save: (id, profile) => db.set('people/' + id, profile)
};

// --- MEDIA ---
const media = {
  maxBytes: 32 * 1048576,
  async upload(blob) {
    const id = uid();
    if (sb) {
      const { error } = await sb.storage.from('media').upload(id, blob);
      if (error) throw error;
      return id;
    }
    const d = await idb;
    if (d) await new Promise((res, rej) => {
      const t = d.transaction('m', 'readwrite'); t.objectStore('m').put(blob, id);
      t.oncomplete = res; t.onabort = t.onerror = () => rej(new Error('device storage is full'));
    });
    urls[id] = URL.createObjectURL(blob); return id;
  },
  url(id) {
    if (sb) return sb.storage.from('media').getPublicUrl(id).data.publicUrl;
    return urls[id] || '';
  }
};

window.GlimpseBackend = (() => {
  return { auth, profiles, db, media };
})();