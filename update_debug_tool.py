import os

file_path = r'c:\Users\Keith\Documents\Code\decentralizedDiscord\src\app.js'

with open(file_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Search for the Debug Button Click Handler to replace it
target_start = "            debugBtn.onclick = async () => {"
start_index = -1
end_index = -1

for i, line in enumerate(lines):
    if target_start in line:
        start_index = i
        break

if start_index != -1:
    # Find end of the debug logic (harder to match exactly, but let's scan for the closing brace before the </script> or next logic)
    # The debug logic ends with `};` and then `}` for the `if (debugBtn)` block.
    # Let's just find the closing brace that matches indentation or look for `logLine('5. Connected Stats: '` and go a few lines down.
    
    for j in range(start_index, len(lines)):
        if "logLine('5. Connected Stats: '" in lines[j]:
            # The closing brace should be a couple lines down
            end_index = j + 2
            break
            
    if end_index != -1:
        new_debug_logic = """            debugBtn.onclick = async () => {
                debugOut.innerText = 'Running Tests v2...';
                let log = '';
                const logLine = (t) => { log += t + '\\n'; debugOut.innerText = log; };
                
                logLine('1. Navigator Online: ' + navigator.onLine);
                
                // Test 2: Heroku with CORS (Default)
                try {
                    logLine('2. Relay (CORS): Pinging...');
                    const res = await fetch('https://gun-manhattan.herokuapp.com/gun', { method: 'GET' });
                    logLine('   SUCCESS: ' + res.status);
                } catch (e) {
                    logLine('   FAIL: ' + e.name + ': ' + e.message);
                }

                // Test 3: Heroku NO-CORS (Connectivity Check)
                try {
                    logLine('3. Relay (NO-CORS): Pinging...');
                    const res = await fetch('https://gun-manhattan.herokuapp.com/gun', { method: 'GET', mode: 'no-cors' });
                    logLine('   SUCCESS: ' + (res.type === 'opaque' ? 'Opaque (Reachable)' : res.status));
                } catch (e) {
                    logLine('   FAIL: ' + e.name + ': ' + e.message);
                }
                
                // Test 4: Gun Configuration
                try {
                    // Import dynamically if possible, or access global if I exposed it?
                    // I verified gun is imported in app.js.
                    // Let's use getPeerLists logic if available.
                    const { default: peers } = getPeerLists();
                    logLine('4. Configured Peers: ' + JSON.stringify(peers));
                    
                    const openPeers = Object.keys(gun._.opt.peers || {});
                    logLine('5. Open Connections: ' + openPeers.length);
                    if (openPeers.length > 0) logLine('   ' + JSON.stringify(openPeers));
                } catch (e) {
                    logLine('   Stats Error: ' + e.message);
                }
            };"""
        
        lines[start_index:end_index+1] = [new_debug_logic + "\n"]
        print("Updated debug logic.")
    else:
        print("Could not find end of debug logic.")
else:
    print("Could not find start of debug logic.")

with open(file_path, 'w', encoding='utf-8') as f:
    f.writelines(lines)
