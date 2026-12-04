document.querySelectorAll('form[data-review]').forEach(form => {
  form.addEventListener('submit', event => {
    const action = event.submitter?.value;
    if (['correction', 'rejected'].includes(action) && !form.querySelector('[name=comment]').value.trim()) {
      event.preventDefault();
      const comment = form.querySelector('[name=comment]');
      comment.setCustomValidity('Add a comment explaining your decision.');
      comment.reportValidity();
      comment.addEventListener('input', () => comment.setCustomValidity(''), {once: true});
      return;
    }
    if (action === 'approve' && !confirm('Approve this membership and queue synchronization with Koha?')) {
      event.preventDefault();
      return;
    }
    form.querySelectorAll('button').forEach(button => {button.classList.add('submitting');});
  });
});
document.querySelectorAll('img[data-document]').forEach(img => {
  img.addEventListener('error', () => {
    img.hidden = true;
    const message = document.createElement('span');
    message.className = 'document-error';
    message.textContent = 'Preview unavailable. Open the document to retry.';
    img.parentElement.appendChild(message);
  });
});

const bulk = document.querySelector('#bulk-approval');
if (bulk) {
  const boxes = [...bulk.querySelectorAll('input[name="registration_ids"]:not(:disabled)')];
  const all = document.querySelector('#select-page');
  const count = document.querySelector('#selection-count');
  function update() {
    const selected = boxes.filter(box => box.checked).length;
    count.textContent = `${selected} selected`;
    all.checked = boxes.length > 0 && selected === boxes.length;
    all.indeterminate = selected > 0 && selected < boxes.length;
    bulk.querySelector('button[type="submit"]').disabled = selected === 0;
  }
  all.addEventListener('change', () => {boxes.forEach(box => {box.checked = all.checked;}); update();});
  boxes.forEach(box => box.addEventListener('change', update));
  bulk.addEventListener('submit', event => {
    const selected = boxes.filter(box => box.checked).length;
    if (!selected || !confirm(`Approve ${selected} selected application(s) and queue Koha synchronization?`)) event.preventDefault();
  });
  update();
}
