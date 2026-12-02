# MeshBench // nRF52840 Node Workbench

A real-world web workbench tailored for the **Seeed Studio SenseCAP Solar Node P1-Pro** and **Seeed Studio Wio Tracker L1 Pro**, wired directly to `@meshtastic/core`, `@meshtastic/transport-web-bluetooth`, and `@meshtastic/transport-web-serial`.

## Quick Start (Windows, macOS, Linux)

1. Install **Node.js 20+** if not already installed (`https://nodejs.org`).
2. Open a terminal inside this folder (or double-click `start-windows.bat` on Windows).
3. Run:
   ```bash
   npm install
   npm run dev
   ```
4. Open **`http://localhost:8080`** in **Google Chrome** or **Microsoft Edge**.

## Connecting Your Nodes

* **Wireless (Web Bluetooth):** Make sure your phone's Meshtastic app is disconnected from the node first (nRF52840 Meshtastic firmware allows 1 active BLE client at a time), then click **Connect Bluetooth**.
* **Hardwired (Web Serial):** Plug in a USB data cable and click **Connect USB**.
* **Flashing Firmware (nRF52840 UF2):**
  1. Download the `.uf2` firmware for your board (`firmware-seeed-sensecap-solar-*.uf2` or `firmware-wio-tracker-l1-*.uf2`) from `flasher.meshtastic.org` or GitHub releases.
  2. Stage the `.uf2` file in the **nRF52840 UF2 Firmware Flasher** panel.
  3. Click **Trigger 1200-Baud DFU Reset** (or double-tap the physical Reset button on the board) so `NRF52BOOT` / `SENSECAP_P1` mounts as a USB drive.
  4. Click **Write .uf2 to Mounted USB Drive** (or drag-and-drop the `.uf2` file onto the drive).
