// Links the board handles itself (a page link, "Show newest", "Go to page
// N") take over only a plain left click. Ctrl/Cmd (new tab), Shift (new
// window), Alt (download) and the middle button stay the browser's, as on
// any other link.

type ClickLike = {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

export function isPlainClick(event: ClickLike): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
