/* Glimpse backend layer. The app talks only to window.GlimpseBackend.
   Supports Supabase for cloud sync and Auth, with local storage fallback. */

/* Everything lives inside this function so names such as uid, db and media
   stay private and cannot clash with the page's own script. */
window.GlimpseBackend = (() => {

/* CONFIG: Paste your Supabase project URL and PUBLIC (anon) key here.
   Never paste your service_role (secret) key in the frontend. */
const SUPABASE_URL = 'https://vqysggwgectzxsqjwfky.supabase.co'; // Replace with your project's URL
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

const emit = () => hydrateLocal().then(() => subs.forEach(f => f()));
if (!sb) addEventListener('storage', e => { if (e.key === DB) emit(); });

// --- CLOUD HELPERS ---
// Supabase reports failures in the result instead of throwing, so surface them.
const check = ({ data, error }) => { if (error) throw error; return data; };
const TABLES = { people: 'profiles', posts: 'posts', comments: 'comments', chats: 'chats' };
const tableFor = path => { const [root, , sub] = path.split('/'); return sub === 'msgs' ? 'messages' : TABLES[root]; };

// The app and the profiles table use different names for two fields.
const PROFILE_FIELDS = ['bio', 'follows', 'likes', 'saved', 'seen', 'read', 'dnd', 'sleep', 'from', 'to', 'uat'];
const declinedKey = id => 'glimpse.declined.' + id;
const toProfile = (id, p, email) => {
  const row = { id, email, username: p.uname, close_friends: p.close || [] };
  for (const k of PROFILE_FIELDS) if (p[k] !== undefined) row[k] = p[k];
  return row;
};
// Declined friend requests have no column, so they are remembered on this device.
const fromProfile = ({ username, close_friends, email, ...p }) =>
  ({ ...p, uname: username, close: close_friends || [], declined: json(declinedKey(p.id), []) });

async function readCloud(path) {
  const table = tableFor(path);
  if (table === 'messages') return check(await sb.from(table).select('*').eq('chat', path.split('/')[1]));
  const data = check(await sb.from(table).select('*'));
  if (table === 'profiles') return data.map(fromProfile);
  if (table === 'chats') {
    // Chat previews come from the newest message in each chat.
    const last = {};
    for (const m of check(await sb.from('messages').select('*').order('t', { ascending: false }).limit(500)))
      last[m.chat] ??= { by: m.by, t: m.t, text: m.share ? 'Shared a reel or post' : m.text };
    return data.map(c => ({ ...c, last: last[c.id] }));
  }
  return data;
}

const watchers = new Set();
const refresh = table => watchers.forEach(w => { if (w.tables.includes(table)) w.load(); });

// --- AUTH ---
const auth = {
  async signIn(usernameOrId, password) {
    if (sb && password) {
      const { data, error } = await sb.auth.signInWithPassword({ email: usernameOrId, password });
      if (error) throw error;
      return data.user.id;
    }
    // Local fallback sign-in
    const id = usernameOrId || uid();
    const accs = json('glimpse.accounts', []);
    if (!accs.includes(id)) local.setItem('glimpse.accounts', JSON.stringify([...accs, id]));
    session.setItem('glimpse.user', id); local.setItem('glimpse.last', id);
    return id;
  },
  async signUp(username, password) {
    if (sb) {
      const { data, error } = await sb.auth.signUp({ email: username, password });
      if (error) throw error;
      if (!data.user) throw new Error('Sign up failed.');
      const id = data.user.id;
      // Create initial profile
      const { error: pErr } = await sb.from('profiles').insert({ id, username, uat: Date.now() });
      if (pErr) throw pErr;
      return id;
    }
    throw new Error('Supabase not configured for sign up.');
  },
  async currentUser() {
    if (sb) return check(await sb.auth.getSession()).session?.user.id || null;
    const s = session.getItem('glimpse.user'); if (s === 'OUT') return null;
    const id = s || local.getItem('glimpse.last');
    const accs = json('glimpse.accounts', []);
    if (accs.includes(id)) { session.setItem('glimpse.user', id); return id; }
    return accs.length ? null : auth.signIn();
  },
  async signOut() {
    if (sb) return void check(await sb.auth.signOut());
    session.setItem('glimpse.user', 'OUT'); local.removeItem('glimpse.last');
  },
  async accounts() { return sb ? [] : json('glimpse.accounts', []); }
};

// --- DATABASE ---
const db = {
  subscribe(path, cb, onError = () => {}) {
    if (sb) {
      const table = tableFor(path);
      let live = true, latest = 0;
      const load = async () => {
        const n = ++latest;
        try { const data = await readCloud(path); if (live && n === latest) cb(data); }
        catch (e) { if (live && n === latest) onError(e); }
      };
      const watcher = { tables: table === 'chats' ? ['chats', 'messages'] : [table], load };
      watchers.add(watcher);
      const channel = sb.channel('glimpse:' + uid());
      watcher.tables.forEach(t => channel.on('postgres_changes', { event: '*', schema: 'public', table: t }, load));
      channel.subscribe();
      load();
      return () => { live = false; watchers.delete(watcher); sb.removeChannel(channel); };
    }
    const f = () => cb(rows(path)); subs.add(f); hydrateLocal().then(f);
    return () => subs.delete(f);
  },
  async set(path, doc) {
    if (!sb) return writeLocal(d => { d[path] = doc; });
    const [, id, , msgId] = path.split('/'), table = tableFor(path);
    if (table === 'profiles') {
      const { session: active } = check(await sb.auth.getSession());
      if (!active) throw new Error('You are logged out.');
      local.setItem(declinedKey(id), JSON.stringify(doc.declined || []));
      check(await sb.from(table).upsert(toProfile(id, doc, active.user.email)));
    } else if (table === 'chats') {
      if (doc.last) return; // preview update only; see readCloud
      check(await sb.from(table).upsert({ ...doc, id }));
    } else if (table === 'messages') {
      check(await sb.from(table).insert({ ...doc, id: msgId, chat: id }));
    } else {
      check(await sb.from(table).insert({ ...doc, id }));
    }
    refresh(table);
  },
  async remove(path) {
    if (!sb) return writeLocal(d => { delete d[path]; });
    const [, id, , msgId] = path.split('/'), table = tableFor(path);
    check(await sb.from(table).delete().eq('id', msgId || id));
    refresh(table);
  }
};

// --- PROFILES ---
const profiles = {
  subscribe: (cb, onError) => db.subscribe('people', cb, onError),
  save: (id, profile) => db.set('people/' + id, profile)
};

// --- MEDIA ---
const media = {
  maxBytes: 32 * 1048576,
  async upload(blob) {
    const id = uid();
    if (sb) {
      check(await sb.storage.from('media').upload(id, blob));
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

return { cloud: !!sb, auth, profiles, db, media };
})();
