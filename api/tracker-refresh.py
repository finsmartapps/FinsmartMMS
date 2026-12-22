"""Daily refresh of the HubSpot sheets in the Sales Activity Tracker workbook (Vercel Cron, see vercel.json).

It only writes the Data_Calls, Data_Emails and Data_Meetings sheets. Everything the team types is left alone, and the
new file is compared with the old one before it is uploaded. If somebody saves the workbook while this runs, the run
starts again from the newer file, so their change is not lost.

Environment variables:
  HUBSPOT_TOKEN                read-only HubSpot key
  DRIVE_SERVICE_ACCOUNT_JSON   Google service account key file; needs Contributor access to the tracker folder
  CRON_SECRET                  required
  ACTIVITY_REPORT_ALERT_TO     optional, told when the refresh failed (sent with SMTP_*)

?mode=check  does everything except the upload and reports what would change
?mode=copy   uploads the result as a separate "TEST - ..." file next to the tracker

A work day is one US Eastern calendar day: it holds Piyush's whole shift (4 PM to about 2 AM IST) and Nathan's (6 AM to
3 PM Hawaii). Responses and logs carry counts only, never contact data.
"""
import datetime as dt
import html
import io
import json
import os
import re
import smtplib
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from email.message import EmailMessage
from http.server import BaseHTTPRequestHandler
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import requests
from openpyxl import load_workbook
from openpyxl.styles import Alignment
from openpyxl.worksheet.formula import ArrayFormula

ET, IST, UTC = ZoneInfo('America/New_York'), ZoneInfo('Asia/Kolkata'), dt.timezone.utc
DAYS_BACK = 5  # re-read this many days, to catch calls and emails that were logged late
XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
DATA_SHEETS = ('Data_Calls', 'Data_Emails', 'Data_Meetings')

DISPOSITION = {
    'f240bbac-87c9-4f6e-bf70-924b57d47db7': 'Connected', '73a0d17f-1163-4015-bdd5-ec830791da20': 'No answer',
    'b2cf5968-551e-4856-9783-52b3da59a7d0': 'Left voicemail', 'a4c4c377-d246-4b32-a13b-75a56a4cd0ff': 'Left live message',
    '9d9162e7-6cf3-4944-bf63-4dff82258764': 'Busy', '17b47fee-58de-441e-a44c-c6300d46f273': 'Wrong number',
}
CALL_STATUS = {'COMPLETED': 'Connected', 'NO_ANSWER': 'No answer', 'BUSY': 'Busy', 'FAILED': 'Failed', 'CANCELED': 'Cancelled', 'MISSED': 'Missed'}
OUTCOME = {'COMPLETED': 'Completed', 'RESCHEDULED': 'Rescheduled', 'NO_SHOW': 'No show', 'CANCELED': 'Cancelled', 'SCHEDULED': 'Scheduled'}
# Group, internal and vendor meetings. Keep the same list in lib/activity-report.ts (NOT_SALES).
NOT_SALES = ('team huddle', 'chapter meeting', 'daily sales huddle', 'reevo')
COUNTS = '=IF(OR(E%d="Cancelled",E%d="No show",E%d="Rescheduled"),0,1)'
NO_CONTACT, NO_CONTACT_NOTE = '(no contact linked)', '(no notes on contact)'


# ---- HubSpot ----

def hubspot(path, body):
    for attempt in range(6):
        r = requests.post('https://api.hubapi.com' + path, json=body, timeout=30,
                          headers={'Authorization': 'Bearer ' + os.environ['HUBSPOT_TOKEN']})
        if r.status_code == 429 or r.status_code >= 500:
            time.sleep(1 + attempt)
            continue
        if not r.ok:
            raise RuntimeError(f'HubSpot returned {r.status_code} for {path}')
        return r.json()
    raise RuntimeError(f'HubSpot kept refusing {path}')


def search(kind, owners, start, end, properties):
    rows, after = [], None
    while True:
        body = {
            'limit': 200, 'properties': properties, 'sorts': [{'propertyName': 'hs_timestamp', 'direction': 'ASCENDING'}],
            'filterGroups': [{'filters': [
                {'propertyName': 'hubspot_owner_id', 'operator': 'IN', 'values': owners},
                {'propertyName': 'hs_timestamp', 'operator': 'BETWEEN', 'value': ms(start), 'highValue': ms(end) - 1},
            ]}],
        }
        if after:
            body['after'] = after
        d = hubspot(f'/crm/v3/objects/{kind}/search', body)
        if d['total'] > 10_000:
            raise RuntimeError(f'Too many {kind} for one search ({d["total"]})')
        rows += d['results']
        after = d.get('paging', {}).get('next', {}).get('after')
        if not after:
            if len(rows) != d['total']:
                raise RuntimeError(f'HubSpot returned {len(rows)} of {d["total"]} {kind}')
            return rows


def contacts_of(meeting_ids):
    """{meeting id: [{id, name, email, company}]}"""
    links = defaultdict(list)
    for i in range(0, len(meeting_ids), 100):
        d = hubspot('/crm/v4/associations/meetings/contacts/batch/read', {'inputs': [{'id': m} for m in meeting_ids[i:i + 100]]})
        for r in d.get('results', []):
            links[str(r['from']['id'])] += [str(t['toObjectId']) for t in r['to']]
    ids = sorted({c for v in links.values() for c in v})
    people = {}
    for i in range(0, len(ids), 100):
        d = hubspot('/crm/v3/objects/contacts/batch/read', {'inputs': [{'id': c} for c in ids[i:i + 100]], 'properties': ['firstname', 'lastname', 'email', 'company']})
        for r in d['results']:
            p = r['properties']
            people[str(r['id'])] = {
                'id': str(r['id']), 'email': p.get('email') or '', 'company': p.get('company') or '',
                'name': f"{p.get('firstname') or ''} {p.get('lastname') or ''}".strip(),
            }
    return {m: [people[c] for c in links.get(m, []) if c in people] for m in meeting_ids}


def plain(s, limit):
    s = re.sub(r'<(br|/p|/div|/li)[^>]*>', ' ', s or '', flags=re.I)
    s = html.unescape(re.sub(r'<[^>]+>', '', s))
    s = re.sub(r'[\x00-\x1f\s]+', ' ', s).strip()
    return s if len(s) <= limit else s[:limit - 3].rstrip() + '...'


def last_note(contact_ids):
    """The newest note on any of these contacts, as (date, 'dd-Mmm-yy: text'), or None."""
    d = hubspot('/crm/v3/objects/notes/search', {
        'limit': 5, 'properties': ['hs_note_body', 'hs_timestamp'], 'sorts': [{'propertyName': 'hs_timestamp', 'direction': 'DESCENDING'}],
        'filterGroups': [{'filters': [{'propertyName': 'associations.contact', 'operator': 'EQ', 'value': c}]} for c in contact_ids[:5]],
    })
    for r in d['results']:
        body = plain(r['properties'].get('hs_note_body'), 400)
        if body:
            day = when(r['properties']['hs_timestamp']).astimezone(ET).date()
            return day, f'{day:%d-%b-%y}: {body}'
    return None


# ---- Google Drive ----

class Drive:
    API = 'https://www.googleapis.com'

    def __init__(self):
        from google.auth.transport.requests import AuthorizedSession
        from google.oauth2 import service_account
        info = json.loads(os.environ['DRIVE_SERVICE_ACCOUNT_JSON'])
        self.http = AuthorizedSession(service_account.Credentials.from_service_account_info(info, scopes=['https://www.googleapis.com/auth/drive']))

    def call(self, method, path, **kw):
        kw.setdefault('params', {})['supportsAllDrives'] = 'true'
        r = self.http.request(method, self.API + path, timeout=60, **kw)
        if not r.ok:
            try:
                why = r.json()['error']['message']
            except Exception:
                why = r.reason
            raise RuntimeError(f'Google Drive returned {r.status_code}: {why}')
        return r

    def find(self, name):
        d = self.call('GET', '/drive/v3/files', params={
            'q': f"name = '{name}' and trashed = false", 'includeItemsFromAllDrives': 'true',
            'fields': 'files(id,parents,headRevisionId,capabilities(canEdit))',
        }).json()
        if len(d['files']) != 1:
            raise RuntimeError(f'Expected one file named "{name}", found {len(d["files"])}')
        return d['files'][0]

    def revision(self, file_id):
        return self.call('GET', f'/drive/v3/files/{file_id}', params={'fields': 'headRevisionId'}).json()['headRevisionId']

    def download(self, file_id):
        return self.call('GET', f'/drive/v3/files/{file_id}', params={'alt': 'media'}).content

    def replace(self, file_id, data):
        self.call('PATCH', f'/upload/drive/v3/files/{file_id}', params={'uploadType': 'media'}, data=data, headers={'Content-Type': XLSX})

    def create(self, name, parent, data):
        made = self.call('POST', '/drive/v3/files', params={'fields': 'id'}, json={'name': name, 'parents': [parent], 'mimeType': XLSX}).json()
        self.replace(made['id'], data)


# ---- dates and cells ----

def when(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))


def ms(day):
    """Midnight US Eastern at the start of the day, as HubSpot's milliseconds."""
    return int(dt.datetime.combine(day, dt.time(0), ET).timestamp() * 1000)


def as_date(v):
    return v.date() if isinstance(v, dt.datetime) else v


def as_time(v):
    if isinstance(v, dt.datetime):
        return v.time()
    if isinstance(v, str):  # some older rows hold the time as text; used for sorting only
        for f in ('%I:%M %p', '%H:%M:%S', '%H:%M'):
            try:
                return dt.datetime.strptime(v.strip(), f).time()
            except ValueError:
                pass
        return dt.time(0)
    return v or dt.time(0)


def who(title):
    if title.startswith('Outgoing Call To '):
        return title[len('Outgoing Call To '):].split(' From ')[0].strip()
    if title.startswith('Incoming') and ' From ' in title:
        return title.split(' From ')[1].split(' To ')[0].strip()
    return ''


def values(ws):
    def flat(v):
        return (v.ref, v.text) if isinstance(v, ArrayFormula) else v
    return {c.coordinate: flat(c.value) for row in ws.iter_rows() for c in row if c.value is not None}


def reps(wb):
    st, out = wb['Setup'], {}
    for r in range(12, 40):
        name, owner = st.cell(r, 1).value, str(st.cell(r, 2).value or '')
        if name and owner.isdigit():
            out[owner] = name
    if not out:
        raise RuntimeError('No sales reps were found on the Setup sheet')
    return out


# ---- what goes into the sheets ----

def call_rows(items, names):
    for x in items:
        p = x['properties']
        status = (p.get('hs_call_status') or '').upper()
        if status == 'IN_PROGRESS' or (not p.get('hs_call_duration') and not status):
            continue
        t, title = when(p['hs_timestamp']).astimezone(ET), p.get('hs_call_title') or ''
        result = DISPOSITION.get(p.get('hs_call_disposition') or '') or CALL_STATUS.get(status) \
            or next((w for w in ('Failed', 'Missed', 'Rejected') if w in title), 'Other')
        yield (t.date(), t.time().replace(microsecond=0), names[p['hubspot_owner_id']],
               'Outbound' if p.get('hs_call_direction') == 'OUTBOUND' else 'Inbound', who(title), result,
               round(int(p.get('hs_call_duration') or 0) / 60000, 2))


def email_rows(items, names):
    for x in items:
        p = x['properties']
        t = when(p['hs_timestamp']).astimezone(ET)
        yield (t.date(), t.time().replace(microsecond=0), names[p['hubspot_owner_id']],
               'Sent' if p.get('hs_email_direction') == 'EMAIL' else 'Received', p.get('hs_email_subject') or '')


def write_days(ws, rows, first, last):
    """Replaces the rows from first to last and keeps the others. Returns (kept, before, now)."""
    old = [(as_date(r[0]),) + tuple(r[1:]) for r in ws.iter_rows(min_row=2, values_only=True) if r[0]]
    keep = [r for r in old if not first <= r[0] <= last]
    ws.delete_rows(2, ws.max_row)
    for r in sorted(keep + rows, key=lambda r: (r[0], as_time(r[1]))):
        ws.append(list(r))
        ws.cell(ws.max_row, 1).number_format = 'dd-mmm-yy'
        ws.cell(ws.max_row, 2).number_format = 'h:mm AM/PM'
    return len(keep), len(old) - len(keep), len(rows)


def write_meetings(ws, items, names, today):
    """Rebuilds the sheet. Attendees and hand-written notes already in it are kept, matched by meeting ID."""
    known = {str(r[11]): r for r in ws.iter_rows(min_row=2, max_col=14, values_only=True) if r[11]}
    items = [x for x in items if not any(t in (x['properties'].get('hs_meeting_title') or '').lower() for t in NOT_SALES)]
    recent = {str(x['id']) for x in items if when(x['properties']['hs_timestamp']).astimezone(ET).date() >= today - dt.timedelta(days=7)}
    look_up = [str(x['id']) for x in items if str(x['id']) in recent or not (known.get(str(x['id'])) or [None] * 14)[8]]
    contacts = contacts_of(look_up) if look_up else {}

    def outside(mid):
        return [c for c in contacts.get(mid, []) if not c['email'].lower().endswith('@finsmartaccounting.com')]

    with ThreadPoolExecutor(3) as pool:
        asked = [m for m in look_up if outside(m)]
        notes = dict(zip(asked, pool.map(lambda m: last_note([c['id'] for c in outside(m)]), asked)))

    rows = []
    for x in items:
        p, mid = x['properties'], str(x['id'])
        t, rep = when(p['hs_timestamp']), names[p['hubspot_owner_id']]
        booked = when(p['hs_createdate']).astimezone(ET).date() if p.get('hs_createdate') else t.astimezone(ET).date()
        old = known.get(mid) or [None] * 14
        people, company, mail, meeting_note, contact_note = old[8:11] + old[12:14] if known.get(mid) else (None,) * 5
        if not people or people == NO_CONTACT:
            ext = [c for c in outside(mid) if c['name'] != rep]
            people = ', '.join(c['name'] or c['email'] for c in ext) or NO_CONTACT
            company = next((c['company'] for c in ext if c['company']), None)
            mail = ', '.join(c['email'] for c in ext if c['email']) or None
        if not meeting_note or meeting_note.startswith('(no notes'):
            meeting_note = plain(p.get('hs_internal_meeting_notes'), 400) or meeting_note
        note = notes.get(mid)
        if note:
            try:
                have = dt.datetime.strptime((contact_note or '')[:9], '%d-%b-%y').date()
            except ValueError:
                have = None
            if have is None or note[0] > have:
                contact_note = note[1]
        elif not contact_note and mid in contacts:
            contact_note = NO_CONTACT_NOTE
        rows.append([t.astimezone(ET).date(), t.astimezone(ET).time(), rep, p.get('hs_meeting_title') or '(no title in HubSpot)',
                     OUTCOME.get((p.get('hs_meeting_outcome') or '').upper(), ''), None, booked, t.astimezone(IST).time(),
                     people, company, mail, mid, meeting_note, contact_note])
    rows.sort(key=lambda r: (r[0], r[1]))
    ws.delete_rows(2, ws.max_row)
    for i, r in enumerate(rows, 2):
        r[5] = COUNTS % (i, i, i)
        ws.append(r)
        for col, f in ((1, 'dd-mmm-yy'), (2, 'h:mm AM/PM'), (7, 'dd-mmm-yy'), (8, 'h:mm AM/PM')):
            ws.cell(i, col).number_format = f
        for col in (13, 14):
            ws.cell(i, col).alignment = Alignment(wrap_text=True, vertical='top')
    return len(known), len(rows)


def rebuild(data, month, first, last):
    """New workbook bytes and a summary of counts."""
    wb = load_workbook(io.BytesIO(data))
    names = reps(wb)
    owners, end = list(names), last + dt.timedelta(days=1)
    with ThreadPoolExecutor(3) as pool:
        calls = pool.submit(search, 'calls', owners, first, end, ['hs_timestamp', 'hubspot_owner_id', 'hs_call_title', 'hs_call_direction', 'hs_call_disposition', 'hs_call_status', 'hs_call_duration'])
        emails = pool.submit(search, 'emails', owners, first, end, ['hs_timestamp', 'hubspot_owner_id', 'hs_email_subject', 'hs_email_direction'])
        meetings = pool.submit(search, 'meetings', owners, month, last + dt.timedelta(days=90), ['hs_timestamp', 'hs_createdate', 'hubspot_owner_id', 'hs_meeting_title', 'hs_meeting_outcome', 'hs_internal_meeting_notes'])
        calls, emails, meetings = calls.result(), emails.result(), meetings.result()

    before = {ws.title: values(ws) for ws in wb if ws.title not in DATA_SHEETS}
    c = write_days(wb['Data_Calls'], list(call_rows(calls, names)), first, last)
    e = write_days(wb['Data_Emails'], list(email_rows(emails, names)), first, last)
    m = write_meetings(wb['Data_Meetings'], meetings, names, last)
    if m[0] >= 5 and m[1] < m[0] / 2:
        raise RuntimeError(f'Only {m[1]} meetings came back and the sheet has {m[0]}; nothing was saved')

    out = io.BytesIO()
    wb.save(out)
    again = load_workbook(io.BytesIO(out.getvalue()))
    if {ws.title: values(ws) for ws in again if ws.title not in DATA_SHEETS} != before or again.sheetnames != wb.sheetnames:
        raise RuntimeError('The new file does not match the team sheets; nothing was saved')
    summary = {
        'from': str(first), 'to': str(last),
        'calls': dict(zip(('kept', 'before', 'now'), c)), 'emails': dict(zip(('kept', 'before', 'now'), e)),
        'meetings': {'before': m[0], 'now': m[1]},
    }
    return out.getvalue(), summary


def periods(today):
    """(first of month, first day, last day) for each monthly workbook the re-read days fall in."""
    first, month = today - dt.timedelta(days=DAYS_BACK - 1), today.replace(day=1)
    if first < month:
        previous = month - dt.timedelta(days=1)
        yield previous.replace(day=1), first, previous
    yield month, max(first, month), today


def refresh(drive, period, mode):
    month, first, last = period
    name = f'Sales Activity Tracker - {month:%B %Y}.xlsx'
    for _ in range(3):
        f = drive.find(name)
        if mode == 'live' and not f['capabilities']['canEdit']:
            raise RuntimeError('The service account can only view the tracker; it needs Contributor access to the folder')
        data, summary = rebuild(drive.download(f['id']), month, first, last)
        if drive.revision(f['id']) != f['headRevisionId']:
            continue  # saved by somebody else meanwhile: start again from their version
        if mode == 'live':
            drive.replace(f['id'], data)
        elif mode == 'copy':
            drive.create(f'TEST - {name}', f['parents'][0], data)
        return summary
    raise RuntimeError('Somebody kept saving the tracker during the update; nothing was changed')


def alert(problems):
    to = os.environ.get('ACTIVITY_REPORT_ALERT_TO')
    if not to:
        return
    msg = EmailMessage()
    msg['Subject'] = 'Sales tracker was not updated from HubSpot today'
    msg['From'], msg['To'] = os.environ['SMTP_FROM'], to
    msg.set_content('\n'.join(f'{k}: {v}' for k, v in problems.items()))
    with smtplib.SMTP(os.environ['SMTP_HOST'], int(os.environ.get('SMTP_PORT') or 587), timeout=20) as s:
        s.starttls()
        s.login(os.environ['SMTP_USER'], os.environ['SMTP_PASS'])
        s.send_message(msg)


def run(mode):
    done, failed = {}, {}
    for period in periods(dt.datetime.now(ET).date()):
        key = f'{period[0]:%B %Y}'
        try:
            done[key] = refresh(Drive(), period, mode)
        except Exception as e:
            failed[key] = f'{type(e).__name__}: {e}' if not isinstance(e, RuntimeError) else str(e)
    if failed:
        print('tracker-refresh failed:', json.dumps(failed))
        if mode == 'live':
            try:
                alert(failed)
            except Exception as e:
                print('tracker-refresh: alert email failed:', type(e).__name__)
    return (500 if failed else 200), {'mode': mode, 'done': done, 'failed': failed}


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        secret = os.environ.get('CRON_SECRET')
        mode = parse_qs(urlparse(self.path).query).get('mode', ['live'])[0]
        if not secret or self.headers.get('Authorization') != f'Bearer {secret}':
            status, body = 401, {'error': 'Unauthorized'}
        elif mode not in ('live', 'check', 'copy'):
            status, body = 400, {'error': 'mode must be live, check or copy'}
        else:
            status, body = run(mode)
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())
