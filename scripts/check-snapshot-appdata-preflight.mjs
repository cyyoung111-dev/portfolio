import {spawnSync} from 'node:child_process';

const tests=['cutover-driver','dormant-owner-port','independent-isolation-probe','independent-writer-trial','independent-http-trial','independent-http-appdata-trial','owner-http-appdata-runner','confirmed-input-authority','confirmed-financial-calculator','confirmed-source-publication','confirmed-owner-kmb-collector','confirmed-owner-bootstrap','confirmed-installation-package','confirmed-installed-owner-ports','owner-fence-recovery-candidate','owner-fence-rebind-adapter-candidate','owner-fence-rebind-integration','owner-runtime-consumer-wiring','owner-legacy-revision-observation734','owner-private-runtime-ports734','confirmed-regular-operations','live-preflight','operating-health','owner-code-backup','owner-window-patch','production-stage-plan','protected-stage','stage-fence','runtime-wire','confirmed-mutation-impact-sweep','worker-discovery','mgmt-queue-route-binding','confirmed-c2-release-bundle734','confirmed-c3-display-projection734','confirmed-c3-monthly-raw734','confirmed-c4-month-runtime734','confirmed-c46-native734','confirmed-c46-business734']
  .map(name=>'scripts/snapshot-appdata/'+name+'.test.mjs');
const outcome=spawnSync(process.execPath,['--test',...tests],{stdio:'inherit'});
if(outcome.error)throw outcome.error;
if(outcome.status!==0||outcome.signal)process.exitCode=1;
