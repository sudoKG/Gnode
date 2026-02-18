import os

file_path = r'c:\Users\Keith\Documents\Code\decentralizedDiscord\src\app.js'

with open(file_path, 'r', encoding='utf-8') as f:
    lines = f.readlines()

# Check if fetchTunnel() is called.
# We look for a line that contains `fetchTunnel();` or `fetchTunnel()`
called = False
for line in lines:
    if 'fetchTunnel();' in line:
        called = True
        break

if not called:
    print("fetchTunnel() is NOT called. Adding it.")
    # Find the end of the fetchTunnel definition.
    # It ends with `};` indentation usually.
    # Searching for `const fetchTunnel =` index.
    start_index = -1
    for i, line in enumerate(lines):
        if 'const fetchTunnel =' in line:
            start_index = i
            break
    
    if start_index != -1:
        # Scan for the closing brace. It's inside `// Auto-Publish Tunnel URL` block.
        # It ends around line 225 based on previous view.
        # Let's look for `function useFallbackRelay() {` which starts nearby.
        for j in range(start_index, len(lines)):
             if 'function useFallbackRelay() {' in lines[j]:
                 # Insert before this function? Or after?
                 # It's better to insert right after the definition.
                 # The definition ends right before `function useFallbackRelay`.
                 lines.insert(j, "    fetchTunnel();\n")
                 break
        
        with open(file_path, 'w', encoding='utf-8') as f:
            f.writelines(lines)
            print("Added fetchTunnel call.")
    else:
        print("Could not find fetchTunnel definition.")
else:
    print("fetchTunnel() IS called.")
