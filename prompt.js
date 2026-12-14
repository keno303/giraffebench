const german = document.documentElement.lang === 'de';
const copy = document.querySelector('#copy');
if (copy) copy.onclick = async () => {
  const prompt = document.querySelector('#prompt');
  try {
    await navigator.clipboard.writeText(prompt.textContent);
    copy.textContent = german ? 'Kopiert' : 'Copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(prompt);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copy.textContent = german ? 'Markiert – bitte kopieren' : 'Selected – copy now';
  }
};
