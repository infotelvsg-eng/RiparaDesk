import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowseFolderEntry, BrowseFoldersResult } from '../shared/types';
import { extractLanIpv4Addresses } from './lan';

/**
 * Checks whether an incoming HTTP request originated from the same machine
 * running the RiparaDesk server (loopback or one of its own LAN IPv4 interfaces).
 */
export function isRequestFromLocalMachine(remoteAddress?: string | null): boolean {
  if (!remoteAddress) return false;
  const clean = remoteAddress.replace(/^::ffff:/, '').trim();
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost') {
    return true;
  }
  const localIps = extractLanIpv4Addresses(os.networkInterfaces());
  return localIps.includes(clean);
}

/**
 * Returns true if the server can open a native OS File Explorer / Finder folder picker
 * visible to the operator making the request.
 */
export function canLaunchNativeFolderPicker(remoteAddress?: string | null): boolean {
  if (!isRequestFromLocalMachine(remoteAddress)) return false;
  if (process.platform === 'win32') return true;
  if (process.platform === 'darwin') return true;
  if (process.platform === 'linux') {
    return Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  }
  return false;
}

/**
 * Launches the native OS folder selection dialog using static, non-shell command arguments
 * so no user-controlled input is ever passed to a shell or script interpreter.
 */
export function openNativeOsFolderPicker(): Promise<{
  supported: boolean;
  cancelled: boolean;
  path?: string;
}> {
  if (process.platform === 'win32') {
    const psScript = [
      'Add-Type -AssemblyName System.Windows.Forms;',
      '$owner = New-Object System.Windows.Forms.Form;',
      '$owner.TopMost = $true;',
      '$owner.StartPosition = "CenterScreen";',
      '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog;',
      '$dlg.Description = "Seleziona la cartella di salvataggio RiparaSoft";',
      '$dlg.ShowNewFolderButton = $true;',
      'if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {',
      '  [Console]::OutputEncoding = [System.Text.Encoding]::UTF8;',
      '  Write-Output $dlg.SelectedPath;',
      '}',
      '$owner.Dispose();',
    ].join(' ');
    return runStaticPickerCommand('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript]);
  }

  if (process.platform === 'darwin') {
    return runStaticPickerCommand('osascript', [
      '-e',
      'POSIX path of (choose folder with prompt "Seleziona la cartella di salvataggio RiparaSoft")',
    ]);
  }

  if (process.platform === 'linux' && (process.env.DISPLAY || process.env.WAYLAND_DISPLAY)) {
    return runStaticPickerCommand('zenity', [
      '--file-selection',
      '--directory',
      '--title=Seleziona cartella salvataggio RiparaSoft',
    ]);
  }

  return Promise.resolve({ supported: false, cancelled: false });
}

function runStaticPickerCommand(
  command: string,
  args: string[]
): Promise<{ supported: boolean; cancelled: boolean; path?: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let settled = false;
    const finish = (res: { supported: boolean; cancelled: boolean; path?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    try {
      const child = spawn(command, args, {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });

      const timer = setTimeout(() => {
        try {
          child.kill();
        } catch {
          // ignore kill error
        }
        finish({ supported: true, cancelled: true });
      }, 120_000);
      timer.unref();

      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdout += chunk;
      });

      child.on('error', () => {
        clearTimeout(timer);
        finish({ supported: false, cancelled: false });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const selected = stdout.trim().replace(/[\\/]+$/, (m) => (m.length > 1 ? m[0] : m));
        if (code === 0 && selected) {
          finish({ supported: true, cancelled: false, path: path.resolve(selected) });
        } else {
          finish({ supported: true, cancelled: true });
        }
      });
    } catch {
      finish({ supported: false, cancelled: false });
    }
  });
}

function collectSystemRoots(defaultBaseDir: string): { label: string; path: string }[] {
  const roots: { label: string; path: string }[] = [];
  const seen = new Set<string>();
  const addRoot = (label: string, targetPath: string) => {
    try {
      const resolved = path.resolve(targetPath);
      const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
      if (seen.has(key)) return;
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return;
      seen.add(key);
      roots.push({ label, path: resolved });
    } catch {
      // skip inaccessible roots
    }
  };

  addRoot('Cartella dati gestionale', defaultBaseDir);

  const home = os.homedir();
  if (home) {
    addRoot('Cartella utente', home);
    addRoot('Desktop', path.join(home, 'Desktop'));
    addRoot('Documenti', path.join(home, 'Documents'));
  }

  if (process.platform === 'win32') {
    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
      const drivePath = `${letter}:\\`;
      addRoot(`Disco ${letter}:`, drivePath);
    }
  } else {
    addRoot('Root (/)', '/');
  }

  return roots;
}

export function listServerFolders(
  requestedDir: string | undefined,
  defaultBaseDir: string,
  nativePickerAvailable: boolean
): BrowseFoldersResult {
  const safeBase = path.resolve(defaultBaseDir);
  try {
    fs.mkdirSync(safeBase, { recursive: true });
  } catch {
    // ignore mkdir race
  }

  let currentPath = safeBase;
  if (typeof requestedDir === 'string' && requestedDir.trim()) {
    const trimmed = requestedDir.trim().replace(/\0/g, '');
    const hasTraversal = trimmed.split(/[\\/]/).includes('..');
    if (!hasTraversal) {
      const candidate = path.resolve(trimmed);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          currentPath = candidate;
        }
      } catch {
        // fall back to safeBase if inaccessible
      }
    }
  }

  const parsedParent = path.dirname(currentPath);
  const parentPath = parsedParent && parsedParent !== currentPath ? parsedParent : null;

  const folders: BrowseFolderEntry[] = [];
  try {
    const entries = fs.readdirSync(currentPath, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (entry.name.startsWith('.') || entry.name === '$RECYCLE.BIN' || entry.name === 'System Volume Information') {
        continue;
      }
      folders.push({
        name: entry.name,
        path: path.join(currentPath, entry.name),
      });
    }
    folders.sort((a, b) => a.name.localeCompare(b.name, 'it', { sensitivity: 'base' }));
  } catch {
    // ignore unreadable directory listing
  }

  return {
    currentPath,
    parentPath,
    roots: collectSystemRoots(safeBase),
    folders,
    nativePickerAvailable,
  };
}

export function createSubfolderInDir(parentDir: string, rawFolderName: string): string {
  const cleanParent = parentDir.trim().replace(/\0/g, '');
  if (!cleanParent || cleanParent.split(/[\\/]/).includes('..')) {
    throw new Error('Percorso cartella superiore non valido.');
  }
  const resolvedParent = path.resolve(cleanParent);
  if (!fs.existsSync(resolvedParent) || !fs.statSync(resolvedParent).isDirectory()) {
    throw new Error('La cartella selezionata non esiste.');
  }

  const cleanName = rawFolderName
    .trim()
    .replace(/[<>:"/\\|?*\0]/g, '')
    .replace(/^\.+$/, '');
  if (!cleanName || cleanName === '.' || cleanName === '..') {
    throw new Error('Inserisci un nome valido per la nuova cartella.');
  }

  const targetPath = path.resolve(resolvedParent, cleanName);
  const boundary = resolvedParent.endsWith(path.sep) ? resolvedParent : resolvedParent + path.sep;
  if (!targetPath.startsWith(boundary)) {
    throw new Error('Percorso nuova cartella non consentito.');
  }

  fs.mkdirSync(targetPath, { recursive: true });
  return targetPath;
}
