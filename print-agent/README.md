# School Print Agent

Prints the files that parents and students upload on the portal's **Print Request** page, straight to your office printer — no clicking needed.

Run it on the computer that is connected to the printer and keep it switched on during school hours.

## One-time setup (Windows)

1. Install **Node.js** (LTS) from https://nodejs.org.
2. Copy this `print-agent` folder to the office computer.
3. Open the folder, then in the address bar type `cmd` and press Enter. Run: `npm install`
4. Copy `config.example.json` to `config.json` and edit it:
   - `adminEmail` / `adminPassword`: the login you use for the portal admin panel.
   - `printers.BW` and `printers.COLOR`: the exact printer names as shown in Windows *Printers & scanners*. Leave a name empty to use the default printer.
   - `autoPrint`: `true` to print automatically, `false` to pause.
5. Double-click `start.bat`. Leave the window open.

To start it automatically when the computer turns on, press Win+R, type `shell:startup`, and put a shortcut to `start.bat` in that folder.

## macOS / Linux

Same steps, but run `node agent.mjs`. Printing uses the system `lp` command, so printer names are the CUPS names (`lpstat -p`).

## How it behaves

- Requests print in the order they arrive. Each finished request is marked **Printed** in Print Desk and its uploaded files are deleted.
- If a print fails, the request is marked **Failed** with the reason, and you can press **Retry** in Print Desk.
- Colour/B&W picks the matching printer. Copies, both-sides and page range are passed to the printer.
- A4, A3 and Legal paper sizes are sent to the printer; "4 × 6 photo" uses whatever the printer is already set to.
- WebP images may not print on every setup — ask for JPG/PNG/PDF if that happens.

## Test without a printer

`set DRY_RUN=1` (Windows) or `DRY_RUN=1 node agent.mjs` (macOS/Linux) only logs what it would print.
