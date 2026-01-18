document.addEventListener('DOMContentLoaded', () => {
    // --- State & Constants ---
    let lockFile = null;
    let unlockFile = null;
    let records = JSON.parse(localStorage.getItem('filo_records') || '[]');

    // --- DOM Elements ---
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanes = document.querySelectorAll('.tab-pane');

    const lockDropZone = document.getElementById('lock-drop-zone');
    const lockFileInput = document.getElementById('lock-file-input');
    const lockFileInfo = document.getElementById('lock-file-info');
    const lockPassword = document.getElementById('lock-password');
    const lockBtn = document.getElementById('lock-btn');

    const unlockDropZone = document.getElementById('unlock-drop-zone');
    const unlockFileInput = document.getElementById('unlock-file-input');
    const unlockFileInfo = document.getElementById('unlock-file-info');
    const unlockPassword = document.getElementById('unlock-password');
    const unlockBtn = document.getElementById('unlock-btn');

    const recordsBody = document.getElementById('records-body');
    const clearRecordsBtn = document.getElementById('clear-records');
    const toast = document.getElementById('toast');

    // --- Tab Switching ---
    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tabId = btn.getAttribute('data-tab');

            tabBtns.forEach(b => b.classList.remove('active'));
            tabPanes.forEach(p => p.classList.remove('active'));

            btn.classList.add('active');
            document.getElementById(tabId).classList.add('active');

            if (tabId === 'records') renderRecords();
        });
    });

    // --- Password Toggle ---
    document.querySelectorAll('.toggle-password').forEach(eye => {
        eye.addEventListener('click', () => {
            const targetId = eye.getAttribute('data-target');
            const input = document.getElementById(targetId);
            if (input.type === 'password') {
                input.type = 'text';
                eye.classList.replace('fa-eye', 'fa-eye-slash');
            } else {
                input.type = 'password';
                eye.classList.replace('fa-eye-slash', 'fa-eye');
            }
        });
    });

    // --- Drag & Drop Setup ---
    function setupDropZone(zone, input, infoDisplay, setFileCallback, btn) {
        zone.addEventListener('click', () => input.click());
        zone.addEventListener('dragover', (e) => {
            e.preventDefault();
            zone.classList.add('drag-over');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.classList.remove('drag-over');
            if (e.dataTransfer.files.length) {
                handleFileSelect(e.dataTransfer.files[0], infoDisplay, setFileCallback, btn);
            }
        });
        input.addEventListener('change', (e) => {
            if (e.target.files.length) {
                handleFileSelect(e.target.files[0], infoDisplay, setFileCallback, btn);
            }
        });
    }

    function handleFileSelect(file, infoDisplay, setFileCallback, btn) {
        setFileCallback(file);
        infoDisplay.textContent = `Selected: ${file.name} (${(file.size / 1024).toFixed(2)} KB)`;
        btn.disabled = false;
    }

    setupDropZone(lockDropZone, lockFileInput, lockFileInfo, (f) => lockFile = f, lockBtn);
    setupDropZone(unlockDropZone, unlockFileInput, unlockFileInfo, (f) => unlockFile = f, unlockBtn);

    // --- Crypto Logic ---

    async function deriveKey(password, salt) {
        const encoder = new TextEncoder();
        const baseKey = await crypto.subtle.importKey(
            'raw',
            encoder.encode(password),
            'PBKDF2',
            false,
            ['deriveKey']
        );
        return crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: salt,
                iterations: 100000,
                hash: 'SHA-256'
            },
            baseKey,
            { name: 'AES-GCM', length: 256 },
            true,
            ['encrypt', 'decrypt']
        );
    }

    async function encryptFile() {
        if (!lockFile || !lockPassword.value) return;

        try {
            showToast('Encrypting...', 'info');
            const salt = crypto.getRandomValues(new Uint8Array(16));
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const key = await deriveKey(lockPassword.value, salt);

            const fileBuffer = await lockFile.arrayBuffer();
            const encryptedContent = await crypto.subtle.encrypt(
                { name: 'AES-GCM', iv: iv },
                key,
                fileBuffer
            );

            // Combine Salt + IV + EncryptedData
            const resultBuffer = new Uint8Array(salt.length + iv.length + encryptedContent.byteLength);
            resultBuffer.set(salt, 0);
            resultBuffer.set(iv, salt.length);
            resultBuffer.set(new Uint8Array(encryptedContent), salt.length + iv.length);

            downloadFile(resultBuffer, lockFile.name + '.filo', 'application/octet-stream');
            addRecord('Lock', lockFile.name, 'Success');
            showToast('File Encrypted Successfully!', 'success');
            resetLock();
        } catch (err) {
            console.error(err);
            showToast('Encryption Failed', 'error');
            addRecord('Lock', lockFile.name, 'Failed');
        }
    }

    async function decryptFile() {
        if (!unlockFile || !unlockPassword.value) return;

        try {
            showToast('Decrypting...', 'info');
            const buffer = await unlockFile.arrayBuffer();
            const data = new Uint8Array(buffer);

            const salt = data.slice(0, 16);
            const iv = data.slice(16, 28);
            const encryptedContent = data.slice(28);

            const key = await deriveKey(unlockPassword.value, salt);

            const decryptedContent = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: iv },
                key,
                encryptedContent
            );

            const originalName = unlockFile.name.replace('.filo', '');
            downloadFile(decryptedContent, originalName, 'application/octet-stream');
            addRecord('Unlock', unlockFile.name, 'Success');
            showToast('File Decrypted Successfully!', 'success');
            resetUnlock();
        } catch (err) {
            console.error(err);
            showToast('Decryption Failed! Check password.', 'error');
            addRecord('Unlock', unlockFile.name, 'Failed');
        }
    }

    function downloadFile(content, fileName, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.click();
        URL.revokeObjectURL(url);
    }

    // --- UI Helpers ---

    function resetLock() {
        lockFile = null;
        lockFileInfo.textContent = '';
        lockPassword.value = '';
        lockBtn.disabled = true;
        lockFileInput.value = '';
    }

    function resetUnlock() {
        unlockFile = null;
        unlockFileInfo.textContent = '';
        unlockPassword.value = '';
        unlockBtn.disabled = true;
        unlockFileInput.value = '';
    }

    function showToast(msg, type) {
        toast.textContent = msg;
        toast.className = `toast show ${type}`;
        setTimeout(() => toast.classList.remove('show'), 3000);
    }

    function addRecord(op, fileName, status) {
        const record = {
            id: Date.now(),
            dateTime: new Date().toLocaleString(),
            op,
            fileName,
            status
        };
        records.unshift(record);
        localStorage.setItem('filo_records', JSON.stringify(records));
        if (document.getElementById('records').classList.contains('active')) renderRecords();
    }

    function renderRecords() {
        recordsBody.innerHTML = records.map(r => `
            <tr>
                <td>${r.dateTime}</td>
                <td>${r.op}</td>
                <td>${r.fileName}</td>
                <td style="color: ${r.status === 'Success' ? 'var(--success-color)' : 'var(--error-color)'}">${r.status}</td>
            </tr>
        `).join('');
    }

    function clearRecords() {
        if (confirm('Clear all records?')) {
            records = [];
            localStorage.setItem('filo_records', JSON.stringify(records));
            renderRecords();
        }
    }

    // --- Listeners ---
    lockBtn.addEventListener('click', encryptFile);
    unlockBtn.addEventListener('click', decryptFile);
    clearRecordsBtn.addEventListener('click', clearRecords);

    // Initial render if on records tab
    if (document.getElementById('records').classList.contains('active')) renderRecords();
});
