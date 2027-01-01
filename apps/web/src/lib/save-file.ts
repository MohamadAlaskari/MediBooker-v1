/** Some browsers start reading the file only after the click has returned. */
const REVOKE_AFTER_MS = 10_000;

/** Hands a file to the browser as a download. Its name is what the person sees in the list. */
export function saveFile(text: string, type: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, REVOKE_AFTER_MS);
}
