// Lightweight attachments renderer for card modal
// Renders audio, images and download links into #modalAttachments
(function(){
  function renderAttachments(attachments, container) {
    container = container || document.getElementById('modalAttachments');
    if (!container) return;
    container.innerHTML = '';
    if (!attachments || attachments.length === 0) {
      container.innerHTML = '<div class="no-attachments">No attachments yet.</div>';
      return;
    }

    attachments.forEach(function(att) {
      var url = att.url || att.fileUrl || null;
      var mime = (att.mime || att.type || '').toLowerCase();

      // If server returned base64 data URI in att.data, convert to blob URL
      if (!url && att.data && att.mime) {
        try {
          var base = att.data.indexOf(',') !== -1 ? att.data.split(',').pop() : att.data;
          var byteChars = atob(base);
          var byteNumbers = new Array(byteChars.length);
          for (var i = 0; i < byteChars.length; i++) {
            byteNumbers[i] = byteChars.charCodeAt(i);
          }
          var byteArray = new Uint8Array(byteNumbers);
          var blob = new Blob([byteArray], { type: att.mime });
          url = URL.createObjectURL(blob);
        } catch (e) {
          console.warn('[attachments] failed to create blob url', e);
        }
      }

      var row = document.createElement('div');
      row.className = 'attachment-row';

      var title = document.createElement('div');
      title.className = 'attachment-title';
      title.textContent = att.name || att.filename || 'attachment';
      row.appendChild(title);

      if (mime.indexOf('audio/') === 0 && url) {
        var player = document.createElement('audio');
        player.controls = true;
        player.src = url;
        player.preload = 'metadata';
        player.className = 'attachment-audio';
        row.appendChild(player);
      } else if (mime.indexOf('image/') === 0 && url) {
        var img = document.createElement('img');
        img.src = url;
        img.alt = att.name || '';
        img.className = 'attachment-image';
        row.appendChild(img);
      } else {
        var a = document.createElement('a');
        a.href = url || '#';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = url ? 'Open / Download' : 'No preview available';
        a.className = 'attachment-link';
        row.appendChild(a);
      }

      container.appendChild(row);
    });
  }

  // Expose for other modules
  window.renderAttachments = renderAttachments;

  // Helper to open modal for a card object with attachments: { title, description, attachments: [] }
  window.showCardModal = function(card) {
    var modalBackdrop = document.getElementById('modalBackdrop');
    var header = document.getElementById('modalHeader');
    var body = document.getElementById('modalBody');
    var att = document.getElementById('modalAttachments');

    if (header) header.textContent = card.title || card.name || '';
    if (body) body.innerHTML = card.description || '';
    renderAttachments(card.attachments || [], att);
    if (modalBackdrop) modalBackdrop.hidden = false;
    // focus close button for accessibility
    setTimeout(function(){
      var btn = document.querySelector('#modal .modal-close');
      if (btn) btn.focus();
    }, 80);
  };
})();
