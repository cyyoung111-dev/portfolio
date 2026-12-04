#!/usr/bin/env python3
"""Exercise read-only FX append preview rules against isolated fixtures."""
import runpy
from datetime import date
from decimal import Decimal
from pathlib import Path

fx = runpy.run_path(str(Path(__file__).with_name('preview-usd-fx-daily.py')))
plan, parse = fx['make_plan'], fx['decode_source_rows']
d1, d2, d3, d4, d5, d6, d7 = (date(2026, 12, i) for i in range(1, 8))
rows = [fx['HEADER'], ['2026-12-02', 'USD', 1324.7], ['2026-12-03', 'USD', 1326.1]]
source = {d2: Decimal('1324.7'), d3: Decimal('1326.1'), d4: Decimal('1322.8')}
assert plan(d4, rows, source, set()) == {
    'status': 'APPEND_CANDIDATE_ONLY', 'date': '2026-12-04', 'write': False,
    'sheet': '환율이력', 'method': 'MAR_2026', 'appendRow': ['2026-12-04', 'USD', 1322.8], 'expectedNextRow': 4}
assert plan(d4, rows + [['2026-12-04', 'USD', 1322.8]], source, set())['status'] == 'UNCHANGED_EXACT_MATCH'
assert plan(d4, rows, {d3: source[d3]}, set())['status'] == 'FX_SOURCE_ROW_UNVERIFIED'
assert plan(d4, rows, source | {d3: Decimal('1326.2')}, set())['status'] == 'EXISTING_RATE_CONFLICT'
assert plan(d4, rows, source, {d4})['status'] == 'CALENDAR_CONFLICT'
assert plan(d5, rows, source, {d5})['status'] == 'FX_CLOSED_NO_ROW'
assert plan(d7, rows, {d7: source[d4]}, {d5, d6})['status'] == 'EXISTING_OVERLAP_UNVERIFIED'
assert plan(d7, rows + [['2026-12-04', 'USD', 1322.8]], source | {d7: Decimal('1324')}, {d5, d6})['status'] == 'APPEND_CANDIDATE_ONLY'
assert plan(d4, rows[:1], source, set())['status'] == 'SEED_NOT_VERIFIED'
assert parse([fx['SOURCE_HEADER'], ['2026/12/03', '1326.10']], d1, d3) == {d3: Decimal('1326.10')}
assert parse([fx['SOURCE_HEADER']], d1, d3) == {}

def error(fn, code):
    try:
        fn()
    except fx['Refusal'] as e:
        assert str(e) == code, (str(e), code)
    else:
        raise AssertionError(code)

error(lambda: parse([['일자', '종가'], ['2026/12/03', '1326.10']], d1, d3), 'KMB_HEADER_UNVERIFIED')
error(lambda: parse([fx['SOURCE_HEADER'], ['2026/12/04', 1322.8]], d1, d3), 'KMB_DATE_OUTSIDE_QUERY')
error(lambda: parse([fx['SOURCE_HEADER'], ['2026/12/03', 1326.1], ['2026/12/03', 1327]], d1, d3), 'KMB_SOURCE_DUPLICATE')
error(lambda: parse([fx['SOURCE_HEADER'], ['2026/12/03', 'N/A']], d1, d3), 'KMB_MAR_INVALID')
error(lambda: plan(d4, rows + [rows[-1]], source, set()), 'SHEET_DUPLICATE')
error(lambda: fx['workbook_rows'](b'<html>unexpected</html>'), 'KMB_RESPONSE_NOT_XLS')
assert plan(d7, rows, source | {d7: Decimal('1324')}, {d5, d6})['status'] == 'REVIEW_PREVIOUS_GAP'
base = ['2025-12-30', 'USD', 1433.9]
assert plan(d4, [rows[0],base,*rows[1:]], source, set())['status'] == 'APPEND_CANDIDATE_ONLY'
error(lambda: plan(d4, [rows[0],['2025-12-30','USD',1434.9],*rows[1:]],source,set()), 'BOUNDARY_RATE_MISMATCH')
error(lambda: parse([fx['SOURCE_HEADER'], ['2026/12/05', 1322.8]],d5,d6), 'KMB_SOURCE_WEEKEND')
# Weekends and the verified year boundary need no maintenance file.
friday = rows + [['2026-12-04', 'USD', 1322.8]]
monday = source | {d7: Decimal('1324')}
assert plan(d5, friday, source, set())['status'] == 'FX_CLOSED_NO_ROW'
assert plan(d7, friday, monday, set())['status'] == 'APPEND_CANDIDATE_ONLY'
assert plan(d7, friday, monday | {d5: Decimal('1320')}, set())['status'] == 'CALENDAR_CONFLICT'
assert plan(d7, friday + [['2026-12-05', 'USD', 1320]], monday, set())['status'] == 'CALENDAR_CONFLICT'
ny = date(2026, 1, 1)
jan2 = date(2026, 1, 2)
year_start = {fx['BOUNDARY']: fx['BOUNDARY_RATE'], jan2: Decimal('1434.90')}
assert plan(ny, [rows[0],base], {fx['BOUNDARY']: fx['BOUNDARY_RATE']}, set())['status'] == 'FX_CLOSED_NO_ROW'
assert plan(jan2, [rows[0],base], year_start, set())['status'] == 'APPEND_CANDIDATE_ONLY'
assert plan(jan2, [rows[0],base], year_start | {ny: Decimal('1434')}, set())['status'] == 'CALENDAR_CONFLICT'
print('USD FX daily: 28 checks PASS (0 writes)')
