"""Beta — postavljanje i održavanje servera (Supabase), bez Supabase CLI.

Privatno (nije u repozitorijumu), folder %USERPROFILE%\\.tabledata\\:
  supabase-token.txt  lični pristupni token (Account → Access Tokens) — nikad se ne ispisuje
  porodica.json       [{"name": "...", "role": "unos|prati|admin"}, ...]
  server.json         ref projekta, VAPID ključevi, tajna za okidače (pravi ga setup)
  nalozi.txt          privremene šifre (pravi ga setup)

Komande:
  py tools/server.py setup             sve: šema, tajne, funkcija, cron, nalozi, js/config.js
  py tools/server.py deploy            samo funkcija „push"
  py tools/server.py schema            samo šema baze (bezbedno ponoviti, podaci ostaju)
  py tools/server.py users             spisak naloga
  py tools/server.py password <ime>    nova privremena šifra
  py tools/server.py tick              ručno pokreni minutnu proveru
  py tools/server.py logs              poslednji zapisi funkcije
  py tools/server.py sql "<upit>"      SQL upit
  py tools/server.py wipe --yes        obriši SVE podatke (dnevnik, šemu terapije, aktivnost) — nalozi ostaju
"""
import base64, json, os, pathlib, secrets, sys, time, unicodedata, urllib.error, urllib.request, uuid

sys.stdout.reconfigure(encoding='utf-8')
ROOT = pathlib.Path(__file__).resolve().parent.parent
PRIV = pathlib.Path(os.environ['USERPROFILE']) / '.tabledata'
STATE_FILE = PRIV / 'server.json'
API = 'https://api.supabase.com/v1'
APP_URL = 'https://tr1fa.github.io/Beta/'
UA = 'beta-setup/1.0'
WORDS = ['sunce', 'reka', 'planina', 'jabuka', 'zvezda', 'oblak', 'lipa', 'more', 'kruska', 'breza', 'leptir', 'vetar']


def token():
    f = PRIV / 'supabase-token.txt'
    if not f.exists():
        sys.exit(f'Nema tokena: {f}\nNapravi ga na supabase.com → Account → Access Tokens i sačuvaj u taj fajl.')
    return f.read_text(encoding='utf-8-sig').strip()


def state():
    return json.loads(STATE_FILE.read_text(encoding='utf-8')) if STATE_FILE.exists() else {}


def save_state(s):
    PRIV.mkdir(exist_ok=True)
    STATE_FILE.write_text(json.dumps(s, indent=2, ensure_ascii=False), encoding='utf-8')


def http(method, url, body=None, headers=None, raw=None, ctype='application/json'):
    h = {'User-Agent': UA, **(headers or {})}
    data = raw
    if body is not None:
        data = json.dumps(body).encode()
        h['Content-Type'] = ctype
    req = urllib.request.Request(url, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            t = r.read().decode('utf-8', 'replace')
            return r.status, (json.loads(t) if t.strip().startswith(('{', '[')) else t)
    except urllib.error.HTTPError as e:
        t = e.read().decode('utf-8', 'replace')
        try:
            return e.code, json.loads(t)
        except Exception:
            return e.code, t


def mgmt(method, path, body=None, raw=None, headers=None, ok=(200, 201, 204)):
    st, res = http(method, API + path, body, {'Authorization': 'Bearer ' + token(), **(headers or {})}, raw)
    if st not in ok:
        raise RuntimeError(f'{method} {path} → {st}: {str(res)[:400]}')
    return res


def sql(q):
    return mgmt('POST', f'/projects/{state()["ref"]}/database/query', {'query': q})


def lit(s):
    return "'" + str(s).replace("'", "''") + "'"


def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


def slug(name):
    n = name.strip().lower().replace('đ', 'dj')
    n = unicodedata.normalize('NFD', n)
    return ''.join(c for c in n if 'a' <= c <= 'z' or '0' <= c <= '9')


# ------------------------------------------------------------------ projekat i ključevi
def find_project(s):
    projects = mgmt('GET', '/projects')
    if s.get('ref'):
        p = next((p for p in projects if p.get('id', p.get('ref')) == s['ref']), None)
        if p:
            return p
    cand = [p for p in projects if any(k in p['name'].lower() for k in ('beta', 'tabledata'))] or projects
    if len(cand) != 1:
        sys.exit('Ne mogu da odredim projekat: ' + ', '.join(p['name'] for p in projects) + '\nUpiši "ref" u ' + str(STATE_FILE))
    return cand[0]


def wait_healthy(ref):
    for _ in range(60):
        p = mgmt('GET', f'/projects/{ref}')
        if p.get('status') == 'ACTIVE_HEALTHY':
            return
        print('  projekat:', p.get('status'), '— čekam…')
        time.sleep(10)
    sys.exit('Projekat nije spreman.')


def api_keys(ref):
    keys = mgmt('GET', f'/projects/{ref}/api-keys?reveal=true')
    def pick(types, names):
        for k in keys:
            v = k.get('api_key') or ''
            if (k.get('type') in types or k.get('name') in names) and v and '·' not in v and '*' not in v:
                return v
        return None
    client = pick(('publishable',), ()) or pick((), ('anon',))
    server = pick(('secret',), ()) or pick((), ('service_role',))
    if not client or not server:
        sys.exit('Nisam dobio API ključeve projekta.')
    return client, server


def auth_headers(key):
    h = {'apikey': key}
    if not key.startswith('sb_'):
        h['Authorization'] = 'Bearer ' + key
    return h


# ------------------------------------------------------------------ funkcija
def bundle():
    d = ROOT / 'supabase' / 'functions' / 'push'
    wp = (d / 'webpush.ts').read_text(encoding='utf-8')
    idx = (d / 'index.ts').read_text(encoding='utf-8')
    idx = '\n'.join(l for l in idx.splitlines() if not l.startswith("import { send, type Vapid } from './webpush.ts';"))
    return f'// GENERISANO iz webpush.ts + index.ts (tools/server.py)\n{wp}\n{idx}\n'


def deploy(ref):
    src = bundle().encode('utf-8')
    meta = json.dumps({'entrypoint_path': 'index.ts', 'name': 'push', 'verify_jwt': False})
    b = '----beta' + uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="metadata"\r\n\r\n{meta}\r\n'
            f'--{b}\r\nContent-Disposition: form-data; name="file"; filename="index.ts"\r\nContent-Type: application/typescript\r\n\r\n').encode() + src + f'\r\n--{b}--\r\n'.encode()
    st, res = http('POST', f'{API}/projects/{ref}/functions/deploy?slug=push', raw=body,
                   headers={'Authorization': 'Bearer ' + token(), 'Content-Type': f'multipart/form-data; boundary={b}'})
    if st in (200, 201):
        print('  funkcija push:', res.get('status', 'ok'), 'v', res.get('version', '?'))
        return
    print('  deploy (multipart) nije uspeo:', st, str(res)[:300], '→ pokušavam stari način')
    body2 = {'slug': 'push', 'name': 'push', 'body': src.decode(), 'verify_jwt': False}
    st, res = http('PATCH', f'{API}/projects/{ref}/functions/push', body2, {'Authorization': 'Bearer ' + token()})
    if st == 404:
        st, res = http('POST', f'{API}/projects/{ref}/functions', body2, {'Authorization': 'Bearer ' + token()})
    if st not in (200, 201):
        sys.exit(f'Deploy funkcije nije uspeo: {st} {str(res)[:400]}')
    print('  funkcija push (stari način):', res.get('status', 'ok'))


# ------------------------------------------------------------------ nalozi
def family():
    f = PRIV / 'porodica.json'
    if not f.exists():
        sys.exit(f'Nema spiska naloga: {f}')
    return json.loads(f.read_text(encoding='utf-8'))


def new_password():
    return f'{secrets.choice(WORDS)}-{secrets.randbelow(9000) + 1000}'


def list_auth_users(url, key):
    st, res = http('GET', f'{url}/auth/v1/admin/users?per_page=200', headers=auth_headers(key))
    if st != 200:
        raise RuntimeError(f'auth users: {st} {str(res)[:300]}')
    return res.get('users', res) if isinstance(res, dict) else res


def ensure_users(s, url, key, reset=None):
    users = {u['email']: u for u in list_auth_users(url, key)}
    pw_file = PRIV / 'nalozi.txt'
    lines = {}
    if pw_file.exists():
        for l in pw_file.read_text(encoding='utf-8').splitlines():
            if '|' in l and not l.startswith(('Ime', '-')):
                parts = [p.strip() for p in l.split('|')]
                lines[parts[0]] = parts
    domains = [s['domain']] if s.get('domain') else ['porodica.beta', 'beta-porodica.example.com', 'example.com']
    for m in family():
        sl = slug(m['name'])
        u = next((users[f'{sl}@{d}'] for d in domains if f'{sl}@{d}' in users), None)
        pw = None
        if not u:
            pw = new_password()
            for d in domains:
                st, res = http('POST', f'{url}/auth/v1/admin/users', {'email': f'{sl}@{d}', 'password': pw, 'email_confirm': True,
                                                                     'user_metadata': {'name': m['name'], 'must_change': True}}, auth_headers(key))
                if st in (200, 201):
                    u = res.get('user', res)
                    if not s.get('domain'):
                        s['domain'] = d
                        domains = [d]
                        save_state(s)
                    break
                print(f'  {m["name"]}: {d} → {st} {str(res)[:160]}')
            if not u:
                sys.exit('Nalog nije napravljen.')
            print(f'  novi nalog: {m["name"]} ({m["role"]})')
        elif reset and slug(reset) == sl:
            pw = new_password()
            st, res = http('PUT', f'{url}/auth/v1/admin/users/{u["id"]}', {'password': pw, 'user_metadata': {'name': m['name'], 'must_change': True}}, auth_headers(key))
            if st != 200:
                sys.exit(f'Šifra nije promenjena: {st} {res}')
            print(f'  nova privremena šifra: {m["name"]}')
        sql(f"insert into public.members (id, name, role) values ({lit(u['id'])}, {lit(m['name'])}, {lit(m['role'])}) "
            f"on conflict (id) do update set name = excluded.name, role = excluded.role")
        if pw:
            lines[m['name']] = [m['name'], m['role'], pw]
        elif m['name'] not in lines:
            lines[m['name']] = [m['name'], m['role'], '(postojeći nalog — šifra nepoznata)']
    out = ['Ime | uloga | privremena šifra (menja se pri prvoj prijavi)', '-' * 60] + [' | '.join(v) for v in lines.values()]
    pw_file.write_text('\n'.join(out) + '\n', encoding='utf-8')
    print(f'  šifre: {pw_file}')


# ------------------------------------------------------------------ setup
def setup():
    PRIV.mkdir(exist_ok=True)
    s = state()
    p = find_project(s)
    ref = p.get('id') or p.get('ref')
    s['ref'] = ref
    print(f'Projekat: {p["name"]} ({ref}, {p.get("region")})')
    wait_healthy(ref)
    url = f'https://{ref}.supabase.co'
    client_key, server_key = api_keys(ref)
    if 'vapid_private' not in s:
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives import serialization
        k = ec.generate_private_key(ec.SECP256R1())
        s['vapid_private'] = b64u(k.private_numbers().private_value.to_bytes(32, 'big'))
        s['vapid_public'] = b64u(k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    s.setdefault('push_secret', secrets.token_urlsafe(32))
    save_state(s)

    print('1/7 šema baze')
    sql((ROOT / 'supabase' / 'schema.sql').read_text(encoding='utf-8'))
    push_url = f'{url}/functions/v1/push'
    sql(f"insert into public.app_secrets (name, value) values ('push_url', {lit(push_url)}), ('push_secret', {lit(s['push_secret'])}) "
        f"on conflict (name) do update set value = excluded.value")

    print('2/7 tajne funkcije')
    mgmt('POST', f'/projects/{ref}/secrets', [
        {'name': 'BETA_SERVICE_KEY', 'value': server_key}, {'name': 'BETA_PUSH_SECRET', 'value': s['push_secret']},
        {'name': 'BETA_VAPID_PUBLIC', 'value': s['vapid_public']}, {'name': 'BETA_VAPID_PRIVATE', 'value': s['vapid_private']},
        {'name': 'BETA_APP_URL', 'value': APP_URL}, {'name': 'BETA_VAPID_SUBJECT', 'value': APP_URL}])

    print('3/7 funkcija push')
    deploy(ref)

    print('4/7 minutna provera (pg_cron)')
    try:
        sql('create extension if not exists pg_cron with schema pg_catalog')
    except RuntimeError:
        sql('create extension if not exists pg_cron')
    sql("select cron.unschedule(jobid) from cron.job where jobname = 'beta-tick'")
    sql("""select cron.schedule('beta-tick', '* * * * *', $job$
      select net.http_post(
        url := (select value from public.app_secrets where name = 'push_url'),
        body := '{"type":"tick"}'::jsonb,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-beta-secret', (select value from public.app_secrets where name = 'push_secret')),
        timeout_milliseconds := 8000)
    $job$)""")

    print('5/7 prijava: bez javne registracije')
    try:
        mgmt('PATCH', f'/projects/{ref}/config/auth', {'disable_signup': True, 'site_url': APP_URL})
    except RuntimeError as e:
        print('  upozorenje:', e)

    print('6/7 nalozi')
    ensure_users(s, url, server_key)

    print('7/7 js/config.js')
    (ROOT / 'js' / 'config.js').write_text(
        '// Javne vrednosti za vezu sa serverom (bezbedno za javni repozitorijum: podatke štite nalozi i pravila u bazi).\n'
        f'export const CLOUD = {json.dumps({"url": url, "key": client_key, "vapid": s["vapid_public"], "domain": s["domain"]}, indent=2)};\n',
        encoding='utf-8')
    save_state(s)
    print('Gotovo.')


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    s = state()
    if cmd == 'setup':
        return setup()
    if not s.get('ref'):
        sys.exit('Prvo: py tools/server.py setup')
    url = f'https://{s["ref"]}.supabase.co'
    if cmd == 'deploy':
        deploy(s['ref'])
    elif cmd == 'schema':
        sql((ROOT / 'supabase' / 'schema.sql').read_text(encoding='utf-8'))
        print('Šema baze je ažurirana.')
    elif cmd == 'users':
        for r in sql('select m.name, m.role, m.last_seen, (select count(*) from public.push_subs p where p.member_id = m.id) as uredjaja from public.members m order by m.created_at'):
            print(f"  {r['name']:<12} {r['role']:<6} uređaja: {r['uredjaja']}  poslednji put: {r['last_seen'] or '-'}")
    elif cmd == 'password' and len(sys.argv) > 2:
        ensure_users(s, url, api_keys(s['ref'])[1], reset=sys.argv[2])
    elif cmd == 'tick':
        print(http('POST', f'{url}/functions/v1/push', {'type': 'tick'}, {'x-beta-secret': s['push_secret']}))
    elif cmd == 'logs':
        q = 'select timestamp, event_message from function_logs order by timestamp desc limit 40'
        now = time.time()
        iso = lambda t: time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))
        res = mgmt('GET', f'/projects/{s["ref"]}/analytics/endpoints/logs.all?sql={urllib.parse.quote(q)}&iso_timestamp_start={iso(now - 3600 * 6)}&iso_timestamp_end={iso(now + 60)}')
        for r in reversed(res.get('result', [])):
            print(time.strftime('%H:%M:%S', time.localtime(int(r['timestamp']) / 1e6)), r['event_message'][:300])
    elif cmd == 'sql' and len(sys.argv) > 2:
        print(json.dumps(sql(sys.argv[2]), indent=1, ensure_ascii=False, default=str))
    elif cmd == 'wipe' and '--yes' in sys.argv:
        sql('delete from public.days; delete from public.docs; delete from public.activity; delete from public.sent_log;')
        print('Obrisani dnevnik, dokumenti i aktivnost (nalozi ostaju).')
    else:
        print(__doc__)


if __name__ == '__main__':
    import urllib.parse  # noqa: E402  (za logs)
    main()
