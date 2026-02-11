function handleSendMessage() {
    const input = $('chat-input');
    const text = input.value.trim();

    // Allow sending if there's text OR an image
    if ((!text && !_pendingImage) || !currentServerId && currentView !== 'dm') return;

    if (currentView === 'dm') {
        if (!currentChannelId) return; // No DM selected
        try {
            sendDirectMessage(currentChannelId, text || 'Sent an image'); // Image support in DMs todo
            // DM images not yet implemented in sendDirectMessage, just text for now
        } catch (err) {
            alert('Failed to send DM: ' + err.message);
        }
    } else {
        if (!currentChannelId) return;
        sendMessage(currentServerId, currentChannelId, text, _pendingImage);
    }

    input.value = '';
    clearPendingUpload();
    input.focus();
}
