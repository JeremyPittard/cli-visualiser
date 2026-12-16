import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SMTCMonitor } from '@coooookies/windows-smtc-monitor';

const MEDIA_KEYS = {
  playPause: 'PlayPause',
  next: 'Next',
  previous: 'Previous',
};

const PLAYBACK_STATUS = { 3: 'STOPPED', 4: 'PLAYING', 5: 'PAUSED' };

export function readNowPlaying() {
  const session = SMTCMonitor.getCurrentMediaSession();
  if (!session) return null;

  const title = session.media?.title?.trim();
  const artist = session.media?.artist?.trim();
  const album = session.media?.albumTitle?.trim();
  const trackNumber = Number(session.media?.trackNumber);
  const albumTrackCount = Number(session.media?.albumTrackCount);
  if (!title && !artist) return null;

  const genres = Array.isArray(session.media?.genres) ? session.media.genres.filter(Boolean) : [];
  const position = session.timeline?.position;
  const duration = session.timeline?.duration;
  return {
    title: title || 'Unknown track',
    artist: artist || 'Unknown artist',
    album: album || 'Unknown album',
    playback: PLAYBACK_STATUS[session.playback?.playbackStatus] ?? null,
    genre: genres.length > 0 ? genres.join(' / ') : null,
    position: Number.isFinite(position) && position >= 0 ? position : null,
    duration: Number.isFinite(duration) && duration > 0 ? duration : null,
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
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk) => { stdout = `${stdout}${chunk}`.slice(-2000); });
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk}`.slice(-2000); });

    child.once('error', (error) => {
      reject(new Error(`Could not start PowerShell: ${error.message}`, { cause: error }));
    });
    child.once('close', (code, signal) => {
      if (code === 0) {
        resolve();
        return;
      }
      const details = (stderr || stdout).trim();
      const status = signal ? `signal ${signal}` : `exit code ${code}`;
      reject(new Error(`Windows media key command failed (${status})${details ? `: ${details}` : ''}`));
    });
  });
}
