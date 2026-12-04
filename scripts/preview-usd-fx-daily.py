#!/usr/bin/env python3
"""Read-only, one-date KMB MAR preview. No Sheets credentials or writes."""
import argparse
import json
import re
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from zoneinfo import ZoneInfo

BASE = 'https://www.kmbco.com/kor/rate/exchange_rate_excel.do'
HEADER = ['날짜', '통화', '환율']
SOURCE_HEADER = ['일자', '매매기준율']
KST = ZoneInfo('Asia/Seoul')
FLOOR = date(2026, 1, 1)
CEILING = date(2026, 12, 31)
BOUNDARY = date(2025, 12, 30)
BOUNDARY_RATE = Decimal("1433.90")
YEAR_START_FX_CLOSED = {date(2025, 12, 31), date(2026, 1, 1)}
XLS_MAGIC = bytes.fromhex('d0cf11e0a1b11ae1')
LIMIT = 2_000_000


class Refusal(ValueError):
    pass


def iso(raw):
    if not isinstance(raw, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', raw):
        raise Refusal('DATE_INVALID')
    try:
        return date.fromisoformat(raw)
    except ValueError:
        raise Refusal('DATE_INVALID') from None


def rate(raw, code='RATE_INVALID'):
    # Limit the canonical KRW/1 USD value; don't accept unit-converted or scientific strings.
    if isinstance(raw, bool) or not re.fullmatch(r'\d{1,5}(\.\d{1,2})?', str(raw)):
        raise Refusal(code)
    try:
        n = Decimal(str(raw))
    except InvalidOperation:
        raise Refusal(code) from None
    if not Decimal('600') <= n <= Decimal('2500'):
        raise Refusal(code)
    return n


def decode_source_rows(rows, first, last):
    if not rows or rows[0][:2] != SOURCE_HEADER:
        raise Refusal('KMB_HEADER_UNVERIFIED')
    result = {}
    for row in rows[1:]:
        if len(row) < 2 or not isinstance(row[0], str) or not re.fullmatch(r'\d{4}/\d{2}/\d{2}', row[0]):
            raise Refusal('KMB_DATE_INVALID')
        d = iso(row[0].replace('/', '-'))
        if not first <= d <= last:
            raise Refusal('KMB_DATE_OUTSIDE_QUERY')
        if d.weekday() >= 5:
            raise Refusal('KMB_SOURCE_WEEKEND')
        if d in result:
            raise Refusal('KMB_SOURCE_DUPLICATE')
        result[d] = rate(row[1], 'KMB_MAR_INVALID')
    return result


def workbook_rows(data):
    if len(data) > LIMIT or not data.startswith(XLS_MAGIC):
        raise Refusal('KMB_RESPONSE_NOT_XLS')
    try:
        import xlrd
        book = xlrd.open_workbook(file_contents=data)
        sheet = book.sheet_by_name('외환환율 (일자별)')
        return [sheet.row_values(i) for i in range(sheet.nrows)]
    except Exception:
        raise Refusal('KMB_WORKBOOK_UNVERIFIED') from None


class RejectRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def fetch_official(first, last):
    url = BASE + '?' + urlencode({'dType': 'USD', 'sDate': first.isoformat(), 'eDate': last.isoformat()})
    try:
        req = Request(url, headers={'User-Agent': 'Mozilla/5.0', 'Accept': 'application/vnd.ms-excel'})
        with build_opener(RejectRedirects).open(req, timeout=15) as response:
            data = response.read(LIMIT+1)
    except OSError:
        raise Refusal('KMB_TRANSPORT_FAILED') from None
    return decode_source_rows(workbook_rows(data), first, last)


def inspect_sheet(rows, target):
    if not isinstance(rows, list) or not rows or rows[0] != HEADER:
        raise Refusal('SHEET_HEADER_UNVERIFIED')
    known, keys = {}, set()
    for row in rows[1:]:
        if not isinstance(row, list) or len(row) != 3:
            raise Refusal('SHEET_ROW_INVALID')
        d = iso(row[0])
        if not isinstance(row[1], str) or not re.fullmatch(r'[A-Z]{3}', row[1]):
            raise Refusal('SHEET_CURRENCY_INVALID')
        k = (d, row[1])
        if k in keys:
            raise Refusal('SHEET_DUPLICATE')
        keys.add(k)
        if row[1] == 'USD':
            if not BOUNDARY <= d <= target or (d < FLOOR and d != BOUNDARY):
                raise Refusal('USD_DATE_OUTSIDE_REVIEW')
            known[d] = rate(row[2])
            if d == BOUNDARY and known[d] != BOUNDARY_RATE:
                raise Refusal('BOUNDARY_RATE_MISMATCH')
    return known


def make_plan(target, rows, source, certified_closed):
    existing = inspect_sheet(rows, target)
    def result(status, **extra):
        return {'status': status, 'date': target.isoformat(), 'write': False, **extra}
    def is_closed(day):
        return day.weekday() >= 5 or day in YEAR_START_FX_CLOSED or day in certified_closed

    if any(is_closed(d) for d in source.keys() | existing.keys()):
        return result('CALENDAR_CONFLICT')
    # Validate official samples for existing keys in the overlap; never overwrite or repair a conflict.
    prior_conflict = any(existing[d] != source[d] for d in existing.keys() & source.keys())
    if prior_conflict:
        return result('EXISTING_RATE_CONFLICT')
    if is_closed(target):
        return result('FX_CLOSED_NO_ROW')
    if target not in source:
        return result('FX_SOURCE_ROW_UNVERIFIED')
    if target in existing:
        return result('UNCHANGED_EXACT_MATCH')
    if not existing:
        return result('SEED_NOT_VERIFIED')
    if max(existing) not in source:
        return result('EXISTING_OVERLAP_UNVERIFIED')
    gap = max(existing) + timedelta(days=1)
    while gap < target:
        if not is_closed(gap):
            return result('REVIEW_PREVIOUS_GAP', firstUnverified=gap.isoformat())
        gap += timedelta(days=1)
    return result('APPEND_CANDIDATE_ONLY', sheet='환율이력', method='MAR_2026',
                  appendRow=[target.isoformat(), 'USD', float(source[target])],
                  expectedNextRow=len(rows)+1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--target', required=True)
    parser.add_argument('--sheet-json', type=Path, required=True, help='Complete A:C values snapshot, ISO dates, no blank rows')
    parser.add_argument('--closed-json', type=Path, help='Independently verified FX closure dates only, list of ISO dates')
    args = parser.parse_args()
    evidence = {'write': False}
    try:
        target = iso(args.target)
        now = datetime.now(KST)
        if target > now.date():
            raise Refusal('FUTURE_DATE')
        if not FLOOR <= target <= CEILING:
            raise Refusal('METHOD_NOT_APPROVED')
        rows = json.loads(args.sheet_json.read_text(encoding='utf-8'))
        existent = inspect_sheet(rows, target)
        raw = json.loads(args.closed_json.read_text(encoding='utf-8')) if args.closed_json else []
        if not isinstance(raw, list):
            raise Refusal('CALENDAR_SCHEMA_INVALID')
        certified = {iso(v) for v in raw}
        first = max(BOUNDARY, min(existent, default=target) if len(existent) <= 1
                    else (max(existent)-timedelta(days=7)))
        source = fetch_official(first, target)
        evidence = make_plan(target, rows, source, certified)
    except (Refusal, OSError, json.JSONDecodeError) as exc:
        evidence['status'] = str(exc) if isinstance(exc, Refusal) else 'LOCAL_INPUT_UNVERIFIED'
    print(json.dumps(evidence, ensure_ascii=False))
    return 0 if evidence.get('status') in ('FX_CLOSED_NO_ROW', 'UNCHANGED_EXACT_MATCH', 'APPEND_CANDIDATE_ONLY') else 2


if __name__ == '__main__':
    raise SystemExit(main())
