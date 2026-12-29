(() => {
  const copy = document.querySelector('[data-bio-copy]');
  const bio = document.getElementById('director-summary');
  if (!bio || !copy) return;
  const ko = document.documentElement.lang === 'ko';
  const feedback = copy.parentElement.querySelector('[role="status"]');
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    feedback.textContent = '';
    try {
      await navigator.clipboard.writeText(bio.textContent);
      feedback.textContent = ko ? '약력을 복사했습니다.' : 'Biography copied.';
    } catch {
      const range = document.createRange();
      range.selectNodeContents(bio);
      const selected = window.getSelection();
      selected.removeAllRanges();
      selected.addRange(range);
      feedback.textContent = ko ? '선택된 약력을 직접 복사해 주세요.' : 'Copy the selected biography.';
    }
  });
})();
