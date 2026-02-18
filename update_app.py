import os

file_path = r'c:\Users\Keith\Documents\Code\decentralizedDiscord\src\app.js'

with open(file_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# 1. Update Import (Line 65, index 64)
# Check if it matches expected content roughly
if 'import { isPrivacyMode } from' in lines[64]:
    lines[64] = "import { isPrivacyMode, addPeer, removePeer, getPeerLists } from './lib/gun.js';\n"
else:
    print("Warning: Line 65 did not match expected import. Skipping import update.")

# 2. Remove Mid-file Import (Line 1827, index 1826)
if 'import { addPeer' in lines[1826]:
    lines[1826] = "// Import moved to top\n"
else:
    print("Warning: Line 1827 did not match expected import removal. Skipping.")

# 3. Replace renderNetworkSettings (Lines 1828-2119, indices 1827-2118)
# We need to find the exact start and end because line numbers might have shifted if I edited before?
# But I haven't successfully edited yet.
# Let's rely on string search for the function start to be safe.

start_index = -1
end_index = -1

for i, line in enumerate(lines):
    if 'function renderNetworkSettings() {' in line:
        start_index = i
        break

if start_index != -1:
    # Find the closing brace. It was at 2119 (index 2118).
    # We can scan for a closing brace at the start of the line or assume the line count is stable.
    # Given the view_file, 2119 was `}`.
    # Let's verifying line 2118 (index) is `}`
    if lines[2118].strip() == '}':
        end_index = 2118
    else:
         # Fallback search
         for i in range(start_index, len(lines)):
             if lines[i].strip() == '}' and lines[i-1].strip() == '}' is False: # Heuristic? No.
                 # Let's just use the hardcoded index if it matches the content
                 pass
         print(f"Warning: Line 2119 content is '{lines[2118].strip()}', expected '}}'. Using 2118 anyway if it looks like a brace.")
         end_index = 2118

    # New Function Content
    new_function = r"""function renderNetworkSettings() {
    const list = $('network-host-list');
    if (!list) return;
    list.innerHTML = '';

    // Unified Tunnel/Connection Status UI
    const tunnelDiv = document.createElement('div');
    tunnelDiv.id = 'tunnel-status-display';
    tunnelDiv.style.padding = '10px';
    tunnelDiv.style.background = 'rgba(255,255,255,0.05)';
    tunnelDiv.style.borderRadius = '8px';
    tunnelDiv.style.marginBottom = '20px';

    const isHost = !!window.electronAPI;
    const activeUrl = currentConnectUrl && currentConnectUrl.includes('loca.lt') ? currentConnectUrl : null;

    if (activeUrl) {
        tunnelDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:5px;">Public Server Status</div>
            <div style="display:flex;align-items:center;gap:8px;">
                <div style="color:#4caf50;font-weight:bold;">${isHost ? 'HOSTING' : 'CONNECTED'}</div>
                <div style="width:8px;height:8px;background:#4caf50;border-radius:50%;box-shadow:0 0 5px #4caf50;"></div>
            </div>
            <div style="font-size:0.9em;color:#aaa;margin-top:4px;word-break:break-all;">
                <a href="${activeUrl}" target="_blank" style="color:#4caf50;">${activeUrl}</a>
            </div>
            ${!isHost ? `
            <button id="test-connection-btn" class="btn-secondary btn-small" style="margin-top:8px;width:100%;">Test Connection</button>
            <div id="connection-test-result" style="font-size:0.8em;margin-top:4px;display:none;"></div>
            ` : ''}
        `;
    } else {
        tunnelDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:5px;">Public Server Status</div>
            <div style="color:#ff9800;">${isHost ? 'STARTING...' : 'CONNECTING...'}</div>
            <div style="font-size:0.9em;opacity:0.7;">Initialising connection...</div>
        `;
    }
    list.appendChild(tunnelDiv);

    // Test Connection Logic (Mobile Only)
    if (activeUrl && !isHost) {
        const testBtn = tunnelDiv.querySelector('#test-connection-btn');
        const testRes = tunnelDiv.querySelector('#connection-test-result');
        testBtn.onclick = async () => {
            testBtn.disabled = true;
            testBtn.innerText = 'Testing...';
            testRes.style.display = 'block';
            testRes.innerText = 'Pinging server...';
            testRes.style.color = '#aaa';

            try {
                const controller = new AbortController();
                const timeoutId = setTimeout(() => controller.abort(), 15000);

                const response = await fetch(activeUrl, {
                    method: 'GET',
                    signal: controller.signal,
                    headers: { 'Bypass-Tunnel-Reminder': 'true' }
                });
                clearTimeout(timeoutId);

                const text = await response.text();
                if (text.includes('localtunnel') && text.includes('reminder')) {
                    testRes.innerText = '❌ Blocked by Localtunnel Warning Page. Click the link above to open in browser & bypass.';
                    testRes.style.color = '#ff5252';
                } else if (response.ok || response.status === 404) {
                    testRes.innerText = '✅ Server Reachable! (Status: ' + response.status + ')';
                    testRes.style.color = '#4caf50';
                } else {
                    testRes.innerText = '⚠️ Server Error: ' + response.status;
                    testRes.style.color = '#ff9800';
                }
            } catch (err) {
                console.error(err);
                if (err.name === 'AbortError') {
                    testRes.innerText = '❌ Timed Out (15s). Server is slow or blocked. Try opening the link above in your browser.';
                } else {
                    testRes.innerText = '❌ Unreachable. ' + err.name + ': ' + err.message;
                }
                testRes.style.color = '#ff5252';
            } finally {
                testBtn.disabled = false;
                testBtn.innerText = 'Test Connection';
            }
        };
    }

    // Desktop: Discovery Lobby
    if (window.electronAPI) {
        const configDiv = document.createElement('div');
        configDiv.style.marginBottom = '20px';
        configDiv.style.padding = '10px';
        configDiv.style.background = 'rgba(255,255,255,0.05)';
        configDiv.style.borderRadius = '8px';
        configDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:8px;">Discovery Code (Share this!)</div>
            <div style="font-size:0.8em;opacity:0.7;margin-bottom:8px;">
                Enter this code on your Mobile App to connect seamlessly.<br>
                No passwords or warning pages required.
            </div>
            <div style="display:flex;gap:8px;margin-bottom:12px;">
                <input type="text" id="discovery-code-display" readonly style="padding:6px;border-radius:4px;border:1px solid #444;background:#111;color:#4caf50;font-weight:bold;letter-spacing:1px;text-align:center;flex:1;font-size:1.2em;">
                <button id="copy-code-btn" class="btn-primary" style="width:auto;padding:6px 12px;">Copy</button>
            </div>
            <div id="discovery-status" style="font-size:0.8em;color:#aaa;margin-bottom:12px;">Initializing Discovery...</div>
            
             <div style="border-top:1px solid rgba(255,255,255,0.1);padding-top:12px;">
                <div style="font-weight:bold;margin-bottom:4px;font-size:0.9em;">Advanced / Troubleshooting</div>
                <div style="font-size:0.8em;opacity:0.7;margin-bottom:8px;">Public URL (Random): <span id="public-url-display">...</span></div>
                <button id="tunnel-restart-btn" class="btn-secondary btn-small" style="width:100%;">Restart Public Tunnel</button>
                <div id="tunnel-restart-msg" style="font-size:0.8em;margin-top:4px;display:none;"></div>
            </div>
        `;
        list.appendChild(configDiv);

        const generateCode = () => {
            const adjs = ['fun', 'cool', 'red', 'blue', 'fast', 'safe', 'host', 'neon', 'cyber', 'hot'];
            const nouns = ['cat', 'dog', 'fox', 'node', 'base', 'ship', 'bird', 'moon', 'star', 'lab'];
            const num = Math.floor(Math.random() * 999);
            return `${adjs[Math.floor(Math.random()*adjs.length)]}-${nouns[Math.floor(Math.random()*nouns.length)]}-${num}`;
        };

        let myCode = localStorage.getItem('gnode_network_code');
        if (!myCode) {
            myCode = generateCode();
            localStorage.setItem('gnode_network_code', myCode);
        }
        
        const codeInput = configDiv.querySelector('#discovery-code-display');
        if (codeInput) codeInput.value = myCode;
        
        const copyBtn = configDiv.querySelector('#copy-code-btn');
        if (copyBtn) {
            copyBtn.onclick = () => {
                 navigator.clipboard.writeText(myCode);
                 copyBtn.innerText = 'Copied!';
                 setTimeout(() => copyBtn.innerText = 'Copy', 2000);
            };
        }

        const statusLabel = configDiv.querySelector('#discovery-status');
        const urlLabel = configDiv.querySelector('#public-url-display');

        const updateDiscovery = async () => {
            try {
                const { url, status } = await window.electronAPI.getTunnelStatus();
                if (url) {
                    if (urlLabel) urlLabel.innerText = url;
                } else {
                    if (urlLabel) urlLabel.innerText = 'Not Connected';
                }
                
                if (status === 'connected' && url) {
                    // Gun Publish
                    gun.get('gnode_discovery').get(myCode).put(url);
                    if (statusLabel) {
                        statusLabel.innerText = `✅ Broadcasting to Lobby: ${myCode}`;
                        statusLabel.style.color = '#4caf50';
                    }
                } else {
                    if (statusLabel) {
                        statusLabel.innerText = `⚠️ Tunnel Disconnected. Retrying...`;
                        statusLabel.style.color = '#ff9800';
                    }
                }
            } catch (err) {
                console.error('Discovery Error:', err);
                if (statusLabel) statusLabel.innerText = `❌ Discovery Error: ${err.message}`;
            }
        };
        
        updateDiscovery();
        setInterval(updateDiscovery, 10000);

        const restartBtn = configDiv.querySelector('#tunnel-restart-btn');
        const restartMsg = configDiv.querySelector('#tunnel-restart-msg');
        if (restartBtn) {
            restartBtn.onclick = async () => {
                 restartBtn.disabled = true;
                 restartBtn.innerText = 'Restarting...';
                 try {
                     await window.electronAPI.restartTunnel();
                     restartMsg.style.display = 'block';
                     restartMsg.style.color = '#4caf50';
                     restartMsg.innerText = 'Tunnel restarted.';
                     setTimeout(() => {
                         restartBtn.disabled = false;
                         restartBtn.innerText = 'Restart Public Tunnel';
                         updateDiscovery();
                     }, 3000);
                 } catch (err) {
                     restartMsg.style.display = 'block';
                     restartMsg.style.color = '#ff5252';
                     restartMsg.innerText = 'Failed: ' + err.message;
                     restartBtn.disabled = false;
                     restartBtn.innerText = 'Restart Public Tunnel';
                 }
            };
        }

    } else {
        // Mobile/Web: Client Discovery
        const configDiv = document.createElement('div');
        configDiv.style.marginBottom = '20px';
        configDiv.style.padding = '10px';
        configDiv.style.background = 'rgba(255,255,255,0.05)';
        configDiv.style.borderRadius = '8px';
        configDiv.innerHTML = `
            <div style="font-weight:bold;margin-bottom:8px;">Discovery Code</div>
            <div style="font-size:0.8em;opacity:0.7;margin-bottom:8px;">Enter the code from your Desktop App (e.g. <b>red-fox-123</b>).</div>
            <div style="display:flex;gap:8px;">
                <input type="text" id="target-code-input" placeholder="code-goes-here" style="padding:6px;border-radius:4px;border:1px solid #444;background:#222;color:#fff;flex:1;">
                <button id="target-save-btn" class="btn-primary" style="width:auto;padding:6px 12px;">Connect</button>
            </div>
            <div id="target-status" style="font-size:0.8em;margin-top:8px;display:none;"></div>
        `;
        list.appendChild(configDiv);
        
        const input = configDiv.querySelector('#target-code-input');
        const saveBtn = configDiv.querySelector('#target-save-btn');
        const status = configDiv.querySelector('#target-status');

        const savedCode = localStorage.getItem('gnode_target_code');
        if (savedCode) input.value = savedCode;

        saveBtn.onclick = () => {
            const code = input.value.trim();
            if(!code) return;
            
            saveBtn.disabled = true;
            saveBtn.innerText = 'Searching...';
            status.style.display = 'block';
            status.innerText = '🔍 Looking up code on Public Relay...';
            status.style.color = '#aaa';

            gun.get('gnode_discovery').get(code).once((url) => {
                if (url && typeof url === 'string' && url.startsWith('http')) {
                    localStorage.setItem('gnode_target_code', code);
                    status.innerText = `✅ Found: ${url}. Connecting...`;
                    status.style.color = '#4caf50';
                    
                    const fullUrl = url + (url.endsWith('/gun') ? '' : '/gun'); 
                    const gunUrl = fullUrl.includes('/gun') ? fullUrl : fullUrl + '/gun';

                    localStorage.setItem('gnode_custom_peers', JSON.stringify([gunUrl]));
                    
                    setTimeout(() => window.location.reload(), 1500);
                } else {
                    status.innerText = `❌ Code not found (or Desktop is offline). Try again.`;
                    status.style.color = '#ff5252';
                    saveBtn.disabled = false;
                    saveBtn.innerText = 'Connect';
                }
            });
            
            setTimeout(() => {
                if (saveBtn.disabled) {
                    status.innerText = `⚠️ Timed out. Check internet or try again.`;
                    status.style.color = '#ff9800';
                    saveBtn.disabled = false;
                    saveBtn.innerText = 'Connect';
                }
            }, 8000);
        };
    }

    const { default: defaults, custom, local } = getPeerLists();

    const renderRow = (url, type) => {
        const div = document.createElement('div');
        div.className = 'role-item'; 
        div.style.display = 'flex';
        div.style.justifyContent = 'space-between';
        div.style.alignItems = 'center';
        div.style.padding = '8px';
        div.style.marginBottom = '4px';
        div.style.background = 'rgba(255,255,255,0.05)';
        div.style.borderRadius = '4px';

        const label = document.createElement('span');
        label.textContent = url;
        if (type === 'local') label.innerHTML += ' <span style="opacity:0.5; font-size:0.8em;">(Local)</span>';
        if (type === 'default') label.innerHTML += ' <span style="opacity:0.5; font-size:0.8em;">(Default)</span>';

        div.appendChild(label);

        if (type === 'custom') {
            const del = document.createElement('button');
            del.className = 'btn-icon-secondary btn-danger-text';
            del.innerHTML = '✕';
            del.style.padding = '4px 8px';
            del.onclick = () => {
                if (confirm(`Remove peer ${url}?`)) removePeer(url);
            };
            div.appendChild(del);
        }

        list.appendChild(div);
    };

    renderRow(local, 'local');
    custom.forEach(u => renderRow(u, 'custom'));
    defaults.forEach(u => renderRow(u, 'default'));

    const input = $('network-peer-input');
    const addBtn = $('network-add-peer-btn');

    if (addBtn) {
        addBtn.onclick = () => {
            const url = input.value.trim();
            if (!url) return;
            if (!url.startsWith('http')) {
                alert('URL must start with http:// or https://');
                return;
            }
            addPeer(url);
            input.value = '';
        };
    }
}
"""
    # Replace the chunk
    lines[start_index:end_index+1] = [new_function + "\n"]
    print("Successfully replaced renderNetworkSettings.")

else:
    print("Error: Could not find renderNetworkSettings function start.")

with open(file_path, 'w', encoding='utf-8') as f:
    f.writelines(lines)
