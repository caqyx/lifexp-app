// Hands a file made in the page to the person. An app installed on an iPhone or iPad has
// no downloads list, so there the system's share sheet ("Save to Files") takes it.

const installedOnIos = (): boolean => (navigator as { standalone?: boolean }).standalone === true;

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  // The browser reads the file after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Resolves to whether the file went out; false = the person closed the share sheet. */
export async function saveFile(file: File): Promise<boolean> {
  if (installedOnIos() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if ((error as { name?: string } | null)?.name === 'AbortError') return false;
      // The tap was too long ago for the sheet: a plain download instead.
    }
  }
  download(file);
  return true;
}
