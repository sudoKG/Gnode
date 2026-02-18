import os

file_path = r'c:\Users\Keith\Documents\Code\decentralizedDiscord\src\app.js'

with open(file_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# We want to find the "Mobile/Web: Client Discovery" section in renderNetworkSettings
# and add a debug button there.

# Search for the specific line
target_line_content = "        // Mobile/Web: Client Discovery"
insert_index = -1

for i, line in enumerate(lines):
    if target_line_content in line:
        insert_index = i
        break

if insert_index != -1:
    # We want to inject the button into the HTML string that follows.
    # The HTML string starts a few lines down.
    # Let's verify context.
    # We can just look for the `list.appendChild(configDiv);` for the mobile section and append another div?
    # Or just modify the innerHTML string.
    
    # Let's find: `div id="target-status"`
    # And append the debug button after it.
    
    for i in range(insert_index, len(lines)):
        if '<div id="target-status"' in lines[i]:
            # Inject button after this line
            lines.insert(i+1, """            <button id="debug-network-btn" class="btn-secondary btn-small" style="margin-top:10px;width:100%;border:1px dashed #666;">🛠️ Debug Connection</button>
            <div id="debug-output" style="font-size:0.7em;color:#aaa;margin-top:5px;white-space:pre-wrap;word-break:break-all;"></div>
""")
            # finding where to attach the listener
            # We need to find `list.appendChild(configDiv);` implies end of that block? 
            # No, we need to attach the listener AFTER `configDiv` is created but BEFORE the end of the `else` block (or `if (!window.electronAPI)` block).
            
            # The code structure is:
            # } else {
            #    ... innerHTML = ...
            #    list.appendChild(configDiv);
            #    ...
            #    saveBtn.onclick = ...
            # }
            
            # We can find `list.appendChild(configDiv);` and add logic after it.
            break
    
    # Now find `const input = configDiv.querySelector('#target-code-input');`
    # and insert the debug logic before/after it.
    for j in range(insert_index, len(lines)):
         if "const input = configDiv.querySelector('#target-code-input');" in lines[j]:
             lines.insert(j, """
        const debugBtn = configDiv.querySelector('#debug-network-btn');
        const debugOut = configDiv.querySelector('#debug-output');
        if (debugBtn) {
            debugBtn.onclick = async () => {
                debugOut.innerText = 'Running tests...';
                let log = '';
                const logLine = (t) => { log += t + '\\n'; debugOut.innerText = log; };
                
                logLine('1. Checking Online State: ' + navigator.onLine);
                
                try {
                    logLine('2. Pinging Relay (Gun Manhattan)...');
                    const res = await fetch('https://gun-manhattan.herokuapp.com/gun', { method: 'GET' });
                    logLine('   Status: ' + res.status);
                    const txt = await res.text();
                    logLine('   Body Len: ' + txt.length);
                } catch (e) {
                    logLine('   FAIL: ' + e.name + ': ' + e.message);
                }

                try {
                    logLine('3. Pinging Google...');
                    const res2 = await fetch('https://www.google.com', { method: 'HEAD', mode: 'no-cors' });
                    logLine('   Status: ' + (res2.type === 'opaque' ? 'OK (Opaque)' : res2.status));
                } catch (e) {
                    logLine('   FAIL: ' + e.name + ': ' + e.message);
                }
                
                logLine('4. Gun Peers: ' + JSON.stringify(gun._.opt.peers));
                logLine('5. Connected Stats: ' + Object.keys(gun._.opt.peers || {}).length);
            };
        }
""")
             break
             
    print("Successfully injected debug button.")

    with open(file_path, 'w', encoding='utf-8') as f:
        f.writelines(lines)
else:
    print("Could not find Mobile section.")
