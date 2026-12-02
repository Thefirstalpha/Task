/**
 * Détection d'un partage d'écran Teams (diagnostic du 2 décembre 2026 : le titre de la fenêtre
 * « Barre de contrôle de partage » n'existe que pendant un partage ; le registre de capture et
 * l'état « ne pas déranger » Windows ne bougent pas).
 *
 * Le script est FIXE, sans aucune entrée externe, et ne lit que les titres des fenêtres visibles
 * des processus Teams. Rien n'est journalisé ni conservé.
 */
import { execFile } from 'node:child_process'

export type SharingState = 'sharing' | 'not-sharing' | 'unknown'

/** Titres (FR/EN) de la barre affichée pendant un partage. Variantes à compléter au besoin. */
const SHARING_BAR_PATTERN =
  /contr[ôo]le\s+(de|du)\s+partage|sharing\s+(control|toolbar)|share\s+control/i

/**
 * Classe une liste de titres de fenêtres Teams. Liste vide (Teams fermé ou aucune fenêtre) : pas
 * de partage. `null` (sortie illisible) : inconnu.
 */
export function classifySharingTitles(titles: readonly string[] | null): SharingState {
  if (titles === null) return 'unknown'
  return titles.some((title) => SHARING_BAR_PATTERN.test(title)) ? 'sharing' : 'not-sharing'
}

const WINDOW_TITLES_SCRIPT = `
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -Namespace TaskProbe -Name Win -MemberDefinition @'
public delegate bool EnumProc(System.IntPtr hWnd, System.IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, System.IntPtr lParam);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern bool IsWindowVisible(System.IntPtr h);
[System.Runtime.InteropServices.DllImport("user32.dll", CharSet=System.Runtime.InteropServices.CharSet.Unicode)] public static extern int GetWindowText(System.IntPtr h, System.Text.StringBuilder s, int n);
[System.Runtime.InteropServices.DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int pid);
'@
$pids = @(Get-Process -Name 'ms-teams','Teams' -ErrorAction SilentlyContinue | ForEach-Object { [int]$_.Id })
$titles = New-Object System.Collections.Generic.List[string]
$cb = [TaskProbe.Win+EnumProc]{ param($h, $l)
  if ([TaskProbe.Win]::IsWindowVisible($h)) {
    $p = 0; [void][TaskProbe.Win]::GetWindowThreadProcessId($h, [ref]$p)
    if ($pids -contains $p) {
      $sb = New-Object System.Text.StringBuilder 512
      [void][TaskProbe.Win]::GetWindowText($h, $sb, 512)
      if ($sb.Length -gt 0) { $titles.Add($sb.ToString()) }
    }
  }
  return $true
}
[void][TaskProbe.Win]::EnumWindows($cb, [IntPtr]::Zero)
ConvertTo-Json -InputObject @($titles) -Compress
`

const PROBE_TIMEOUT_MS = 8_000
const PROBE_MAX_OUTPUT = 256 * 1024

/** Lit les titres des fenêtres Teams via PowerShell (script fixe). `null` si l'exécution échoue. */
export function readTeamsWindowTitles(
  shell: string = process.platform === 'win32' ? 'powershell.exe' : 'pwsh',
): Promise<string[] | null> {
  return new Promise((resolve) => {
    execFile(
      shell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-Command',
        WINDOW_TITLES_SCRIPT,
      ],
      {
        timeout: PROBE_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: PROBE_MAX_OUTPUT,
        encoding: 'utf8',
      },
      (error, stdout) => {
        if (error) return resolve(null)
        try {
          const parsed: unknown = JSON.parse(stdout.trim() || '[]')
          if (!Array.isArray(parsed) || !parsed.every((item) => typeof item === 'string')) {
            return resolve(null)
          }
          resolve(parsed)
        } catch {
          resolve(null)
        }
      },
    )
  })
}

/** Détecteur injectable (tests). */
export type SharingProbe = () => Promise<SharingState>

export const detectTeamsSharing: SharingProbe = async () =>
  classifySharingTitles(await readTeamsWindowTitles())
