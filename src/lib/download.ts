export function downloadText(name: string, text: string, type = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // The browser still needs the address for a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
