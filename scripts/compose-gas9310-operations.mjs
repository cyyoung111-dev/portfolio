import assert from 'node:assert/strict';
import {composeGas9309FundSnapshotPreview} from './compose-gas9309-fund-snapshot-preview.mjs';

export function composeGas9310Operations() {
  const {candidate, manifest} = composeGas9309FundSnapshotPreview();
  assert.equal(manifest.candidateGitBlob, 'e0e495d2fb5c00e5c628c6610d7b08d3408067fe');
  let source = candidate;
  function edit(name, transform) {
    const start = source.indexOf('function ' + name + '(');
    const end = source.indexOf('\n}', start) + 2;
    assert(start >= 0 && end > start);
    const original = source.slice(start, end);
    const changed = transform(original);
    assert.notEqual(changed, original);
    source = source.slice(0, start) + changed + source.slice(end);
  }

  // Parse the transport once. Only these two cached-token readers can run
  // outside writer accounting. Dispatch uses the very same parsed object.
  edit('doPost', fn => {
    const guard = fn.split('\n')[1];
    assert(guard.includes("_issue507GateInvoke_('doPost'"));
    const auth = '  if (!_isAuthorizedRequest(params))';
    assert(fn.includes(auth));
    return fn.replace(guard, '').replace(auth, [
      '  if (!_issue507GateInside_) {',
      "    if (params.action === 'getNhAuthStatusProxy' || params.action === 'getNhCmeQuoteProbe') {",
      '      _issue507GateInside_ = true;',
      '      try { return _dispatchPortfolioPost_(params); }',
      '      finally { _issue507GateInside_ = false; }',
      '    }',
      "    return _issue507GateInvoke_('doPost', _dispatchPortfolioPost_, this, [params]);",
      '  }',
      '  return _dispatchPortfolioPost_(params);',
      '}',
      'function _dispatchPortfolioPost_(params) {',
      auth
    ].join('\n'));
  });
  // The shared cache is a performance hint. Token/configuration mutations
  // retain their own script lock. Night probes serialize per executing user.
  edit('_nhProxyNightReference_', fn => fn.replace('LockService.getScriptLock()', 'LockService.getUserLock()'));
  // Stop at the first independently verified restorable backup.
  edit('_backupSheetBeforeWrite', fn => fn
    .replace('registry.filter(function(record) {\n      return !!verifiedOperationBackup(record);\n    })[0]', 'registry.find(function(record) {\n      return !!verifiedOperationBackup(record);\n    })')
    .replace('var reusableRecord = registry.filter(', 'var reusableRecord = registry.find(')
    .replace('  })[0];\n  if (reusableRecord)', '  });\n  if (reusableRecord)'));
  return source.replaceAll('9.309', '9.310');
}
