// browser.mjs — contrôle du navigateur autonome (start|stop|status).

import { browserStatus, stopBrowser } from '../browser/client.mjs';
import { startBrowser } from '../browser/browser-manager.mjs';
import { print } from '../output.mjs';

export async function run({ args = [], config, json = false } = {}) {
  const sub = args[0] || 'status';
  if (sub === 'start') {
    const res = await startBrowser({
      engine: config.browser?.engine || 'chrome',
      port: config.browser?.port || undefined,
      headless: Boolean(config.browser?.headless),
      startTimeoutSec: config.browser?.startTimeoutSec,
    });
    print(json ? res : `navigateur ${res.alreadyRunning ? 'déjà actif' : 'démarré'} sur :${res.port}`, { json });
    return 0;
  }
  if (sub === 'stop') {
    const res = await stopBrowser();
    print(json ? res : (res.stopped ? 'navigateur arrêté' : 'aucun navigateur à arrêter'), { json });
    return 0;
  }
  const st = await browserStatus();
  print(json ? st : (st.running ? `actif sur :${st.port} (${st.engine}) — profil ${st.profile}` : 'inactif'), { json });
  return 0;
}
