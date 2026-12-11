import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SMTCMonitor } from '@coooookies/windows-smtc-monitor';

const MEDIA_KEYS = {
  playPause: 'PlayPause',
  next: 'Next',
  previous: 'Previous',
};

export function readNowPlaying() {
  const session = SMTCMonitor.getCurrentMediaSession();
  if (!session) return null;

  const title = session.media?.title?.trim();
  const artist = session.media?.artist?.trim();
  const album = session.media?.albumTitle?.trim();
  const trackNumber = Number(session.media?.trackNumber);
  const albumTrackCount = Number(session.media?.albumTrackCount);
  if (!title && !artist) return null;

  return {
    title: title || 'Unknown track',
    artist: artist || 'Unknown artist',
    album: album || 'Unknown album',
    trackNumber: Number.isInteger(trackNumber) && trackNumber > 0 ? trackNumber : null,
    albumTrackCount: Number.isInteger(albumTrackCount) && albumTrackCount > 0 ? albumTrackCount : null,
    app: session.sourceAppId,
  };
}

export function sendMediaControl(action) {
  const script = fileURLToPath(new URL('../scripts/send-media-key.ps1', import.meta.url));
  const command = MEDIA_KEYS[action];
  if (!command) throw new Error(`Unsupported media action: ${action}`);

  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-File',
      script,
      '-Action',
      command,
    ], { windowsHide: true, stdio: 'ignore' });

    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Windows media key command exited with code ${code}`));
    });
  });
}
