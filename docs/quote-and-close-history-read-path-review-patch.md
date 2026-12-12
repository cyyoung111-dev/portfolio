# Quote and close-history read-path review patch (not a release)

Exact changes from commit `e87fd5d65eb085623e688d6f46d3a86fceb4ee83`, preserved separately because the historical 9.285 release composer requires the original Git blob `954fd4aeae767ddac0cb161d3a81003b5b699d1c`. Do not change that pinned source or its hash guard. This patch is against the historical source; it is NOT a complete v376/9.319 deployment package. Apply only the reviewed function changes to the exact owner-verified active source, preserving the gate, all unrelated source and manifest. No runtime performance or cutover success is asserted. No deployment authorization is conferred by this file.

```diff
diff --git a/src/gas/apps_script.gs b/src/gas/apps_script.gs
--- a/src/gas/apps_script.gs
+++ b/src/gas/apps_script.gs
@@ -4350,7 +4350,7 @@ function handleGetPricesCompat(codesParam, persist) {
     var setupStartedMs = Date.now();
     var ss       = getss();
     var todayStr = today();
-    var triggerState = _ensureDailyTriggersOncePerDay(todayStr);
+    var triggerState = persist ? _ensureDailyTriggersOncePerDay(todayStr) : {checked:false, autoFixed:false};
     var reqCodes = codesParam.split(',').map(function(c){ return c.trim(); }).filter(Boolean);
     var cache = CacheService.getScriptCache();
     var cacheRaw = todayStr + '|p=' + (persist ? '1' : '0') + '|' + reqCodes.slice().sort().join(',') + '|provider=' + 'NH';
@@ -4423,11 +4423,13 @@ function handleGetPricesCompat(codesParam, persist) {
 
     // ★ 오늘 가격이력 값이 있어도 KRX 우선으로 재검증/갱신
     //    (가능하면 KRX 값으로 확정, 실패분만 GF fallback)
+    var codeItemsForLookup = [];
     if (reqCodes.length > 0) {
       var codeNameMap = {};
       var codeItemMap = {};
       var codeItemsStartedMs = Date.now();
-      getCodeItems(ss).forEach(function(item) {
+      codeItemsForLookup = getCodeItems(ss);
+      codeItemsForLookup.forEach(function(item) {
         codeNameMap[item.code] = item.name;
         codeItemMap[item.code] = item;
       });
@@ -4478,9 +4480,9 @@ function handleGetPricesCompat(codesParam, persist) {
           sourceByCode[code] = val.source || 'UNKNOWN';
           var saveDate = (val.usedDate && val.usedDate !== todayStr) ? val.usedDate : todayStr;
           priceDates[code] = saveDate;
-          var existingForDate = (saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate);
+          var existingForDate = persist ? ((saveDate === todayStr) ? phPrices : getPriceHistoryRow(ss, saveDate)) : null;
           var canPersistConfirmed = _isConfirmedHistoryPrice_(val, saveDate) || String(val.source || '').toUpperCase() === 'KRX';
-          if (canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {
+          if (persist && canPersistConfirmed && (!existingForDate[code] || Number(existingForDate[code]) !== Number(nextPrice))) {
             if (!newItemsByDate[saveDate]) newItemsByDate[saveDate] = [];
             newItemsByDate[saveDate].push({ code: code, name: codeNameMap[code] || code, price: nextPrice, source: (val.source || 'UNKNOWN') });
           }
@@ -4536,7 +4538,7 @@ function handleGetPricesCompat(codesParam, persist) {
     var otherStartedMs = Date.now();
     reqCodes.forEach(function(code){ requestedSet[code] = true; });
     var neededCurrencies = [];
-    getCodeItems(ss).forEach(function(item) {
+    codeItemsForLookup.forEach(function(item) {
       if (!requestedSet[item.code] || !item.currency || item.currency === 'KRW') return;
       if (neededCurrencies.indexOf(item.currency) === -1) neededCurrencies.push(item.currency);
     });
@@ -4647,16 +4649,15 @@ function handleGetPriceHistory(fromStr, toStr, codesParam) {
 
     data.forEach(function(row) {
       var date   = _normalizeDate(row[0]);
+      if (!date || (fromStr && date < fromStr) || (toStr && date > toStr)) return;
       var code   = _cleanCode(row[1]) || (row[1] || '').toString().trim();
       var name   = (row[2] || '').toString().trim();
       var price  = parseFloat(row[3]) || 0;
-      var savedAt = _normalizeDatetime(row[4]);
-      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';
       var key    = code || name;
-      if (!date || !key || price <= 0) return;
-      if (fromStr && date < fromStr) return;
-      if (toStr   && date > toStr)   return;
+      if (!key || price <= 0) return;
       if (reqAliasToCanonical && !reqAliasToCanonical[key]) return;
+      var savedAt = _normalizeDatetime(row[4]);
+      var source = readCols >= 6 ? (row[5] || '').toString().trim() : '';
       var outKey = reqAliasToCanonical ? (reqAliasToCanonical[key] || key) : key;
       if (!dateMap[date]) dateMap[date] = {};
       var prev = dateMap[date][outKey];
```
