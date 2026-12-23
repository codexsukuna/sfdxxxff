import JSZip from 'jszip';
import { sanitizeLogEntry, serializeStateForRepo } from '../office/rules';
import { OfficeState } from '../types';

export async function exportOfficeZip(state: OfficeState): Promise<void> {
  const zip = new JSZip();

  const readmeText = [
    'Sukuna Software Company — Office Export',
    '=======================================',
    '',
    `Exported at: ${new Date().toISOString()}`,
    `Active Shift: ${state.shift === 'day' ? 'Din (Morning 9 - Evening 6)' : 'Raat (Night 9 - Morning 6)'}`,
    `Dataset photos: ${state.dataset.length}`,
    `Total log entries: ${state.logs.length}`,
    '',
    'Files included:',
    '- README.txt   : Summary of this export',
    '- state.json   : Agents, coins, mood, energy, dataset, logs, GitHub metadata',
    '- dataset.json : Photo dataset metadata (city/area & detail tags)',
    '- logs.txt     : Timestamped office activity logs',
    '',
    'Security Note:',
    'GitHub tokens, Telegram bot tokens, and AI API keys are NEVER included in this ZIP.',
    'All coins shown are internal points only.',
  ].join('\n');

  const safeStateJson = serializeStateForRepo(state);
  const datasetJson = JSON.stringify(state.dataset, null, 2);
  const logsText = state.logs.map((l) => sanitizeLogEntry(String(l))).join('\n');

  zip.file('README.txt', readmeText);
  zip.file('state.json', safeStateJson);
  zip.file('dataset.json', datasetJson);
  zip.file('logs.txt', logsText);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `sukuna-office-export-${stamp}.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
