/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Inicia o download de um Blob adiando a revogação da Object URL para evitar que
 * o gerenciador assíncrono do iOS Safari interrompa o download antes de ler o arquivo.
 */
export function triggerBlobDownload(blob: Blob, filename: string, revokeDelayMs = 2000): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  try {
    a.click();
  } finally {
    document.body.removeChild(a);
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // Ignore revoke errors
        }
      }, Math.max(250, revokeDelayMs));
    }
  }
}

/**
 * Copia texto para a área de transferência com fallback compatível com iOS Safari
 * e Android WebView (quando `navigator.clipboard.writeText` é bloqueado ou indisponível).
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false;

  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below (common on iOS Safari / Android WebView after async ops)
    }
  }

  if (typeof document === 'undefined' || !document.body) return false;

  const previousActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.setAttribute('aria-hidden', 'true');
  textarea.contentEditable = 'true';
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  textarea.style.fontSize = '16px'; // Evita zoom acidental no iOS Safari
  document.body.appendChild(textarea);

  try {
    textarea.focus({ preventScroll: true });
    const selection = typeof window !== 'undefined' ? window.getSelection() : null;
    if (selection && typeof document.createRange === 'function') {
      const range = document.createRange();
      range.selectNodeContents(textarea);
      selection.removeAllRanges();
      selection.addRange(range);
      textarea.setSelectionRange(0, text.length);
    } else {
      textarea.select();
    }
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    selection?.removeAllRanges();
    return Boolean(ok);
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
    if (previousActive && document.body.contains(previousActive)) {
      try {
        previousActive.focus({ preventScroll: true });
      } catch {
        // Ignore focus restore errors
      }
    }
  }
}
