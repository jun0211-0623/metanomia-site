// Keep HTML formatting for word processors, with a plain-text version for notes.
(() => {
  const block = document.querySelector('.report-citation');
  const button = block?.querySelector('button');
  const entry = block?.querySelector('.report-citation__entry');
  const status = block?.querySelector('[role="status"]');
  if (!button || !entry || !status || button.dataset.ready) return;
  const ko = document.documentElement.lang.startsWith('ko');
  button.dataset.ready = '1';
  button.hidden = false;
  let clear;

  async function copy() {
    const plain = entry.textContent;
    const clipboard = navigator.clipboard;
    if (clipboard?.write && window.ClipboardItem) {
      try {
        const item = new ClipboardItem({
          'text/html': new Blob(['<p>' + entry.innerHTML.replace('<cite>', '<i>').replace('</cite>', '</i>') + '</p>'], {type: 'text/html'}),
          'text/plain': new Blob([plain], {type: 'text/plain'})
        });
        await clipboard.write([item]);
        return true;
      } catch { /* Some browsers allow text only. */ }
    }
    if (clipboard?.writeText) {
      try {
        await clipboard.writeText(plain);
        return true;
      } catch { /* Offer a selectable passage instead. */ }
    }
    entry.focus({preventScroll: true});
    const selection = window.getSelection();
    if (selection) {
      const range = document.createRange();
      range.selectNodeContents(entry);
      selection.removeAllRanges();
      selection.addRange(range);
      try {
        if (document.execCommand('copy')) {
          selection.removeAllRanges();
          button.focus({preventScroll: true});
          return true;
        }
      } catch { /* Keep the selection available to copy manually. */ }
    }
    return false;
  }
  button.addEventListener('click', async () => {
    clearTimeout(clear);
    status.textContent = '';
    const copied = await copy().catch(() => false);
    status.textContent = copied
      ? (ko ? '인용 정보를 복사했습니다.' : 'Citation copied.')
      : (ko ? '위 참고문헌을 직접 선택해 복사해 주세요.' : 'Please select the citation above and copy it manually.');
    if (copied) clear = setTimeout(() => { status.textContent = ''; }, 3500);
  });
})();
