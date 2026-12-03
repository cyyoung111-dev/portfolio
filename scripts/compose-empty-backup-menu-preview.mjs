// Source-only review artifact. Do not wire it to a release version or workflow.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {composeGas9318EsClockFormat} from './compose-gas9318-es-clock-format.mjs';

const baselineBlob='7e75f060439978de1f63a91cf867b6cdd57a0a04';
const menuAnchor="      .addItem('백업 진단·정리 후보 조회 (삭제 없음)', 'showSystemBackupDiagnosis')";
const menuAdd="\n      .addItem('오래된 빈 백업 미리보기 (삭제 없음)', 'showEmptyBackupTabsPreview')";
const fragment=readFileSync(new URL('./gas-empty-backup-preview-fragment.gs',import.meta.url),'utf8');

export function composeEmptyBackupMenuPreview(source=composeGas9318EsClockFormat()) {
  const bytes=Buffer.from(source);
  const sha=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
  if(sha!==baselineBlob) throw Error('EMPTY_BACKUP_PREVIEW_REVIEW_BASELINE_CHANGED');
  if(source.split(menuAnchor).length!==2 || source.includes('function showEmptyBackupTabsPreview(')) {
    throw Error('EMPTY_BACKUP_PREVIEW_MENU_ANCHOR_CHANGED');
  }
  return source.replace(menuAnchor,menuAnchor+menuAdd)+'\n'+fragment;
}
