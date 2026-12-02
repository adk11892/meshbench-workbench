import { MeshDevice } from '@meshtastic/core';
import { TransportWebBluetooth } from '@meshtastic/transport-web-bluetooth';
import { TransportWebSerial } from '@meshtastic/transport-web-serial';
import { DiscoveredNode, PacketLogEntry, TelemetrySnapshot } from '../types/mesh';

export interface MeshtasticCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected', detail?: string) => void;
  onMyNodeInfo: (myNodeNum: number) => void;
  onNodeDiscovered: (node: DiscoveredNode) => void;
  onTelemetry: (fromNodeNum: number, patch: Partial<TelemetrySnapshot>) => void;
  onRfMetrics: (fromNodeNum: number, snr: number, rssi: number, hopsAway: number) => void;
  onPacketLog: (entry: PacketLogEntry) => void;
}

export function safeJsonStringify(obj: unknown): string {
  try {
    return JSON.stringify(
      obj,
      (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
      2
    );
  } catch {
    return String(obj);
  }
}

export function formatNodeHex(num: number): string {
  return '!' + (num >>> 0).toString(16).padStart(8, '0');
}

export class RealMeshtasticBridge {
  private device: MeshDevice | null = null;
  private transport: any = null;
  private callbacks: MeshtasticCallbacks;
  public myNodeNum: number | null = null;
  public activeMode: 'ble' | 'serial' | null = null;

  constructor(callbacks: MeshtasticCallbacks) {
    this.callbacks = callbacks;
  }

  async connectBluetooth(): Promise<void> {
    if (!('bluetooth' in navigator)) {
      throw new Error('Web Bluetooth is not supported in this browser. Use Chrome or Edge on desktop/Android.');
    }
    await this.disconnect();
    this.callbacks.onStatusChange('connecting', 'Opening Chrome/Edge Web Bluetooth device picker...');

    const transport = await TransportWebBluetooth.create();
    const device = new MeshDevice(transport);
    this.transport = transport;
    this.device = device;
    this.activeMode = 'ble';

    this.bindEvents(device);
    await device.configure();
    this.callbacks.onStatusChange('connected', 'Connected via Web Bluetooth (BLE GATT)');
  }

  async connectSerial(): Promise<void> {
    if (!('serial' in navigator)) {
      throw new Error('Web Serial is not supported in this browser. Use Chrome or Edge on desktop.');
    }
    await this.disconnect();
    this.callbacks.onStatusChange('connecting', 'Opening USB Serial COM port picker...');

    const transport = await TransportWebSerial.create();
    const device = new MeshDevice(transport);
    this.transport = transport;
    this.device = device;
    this.activeMode = 'serial';

    this.bindEvents(device);
    await device.configure();
    this.callbacks.onStatusChange('connected', 'Connected via USB Web Serial (115200 baud)');
  }

  private bindEvents(device: MeshDevice): void {
    device.events.onMyNodeInfo.subscribe((info: any) => {
      if (info?.myNodeNum) {
        this.myNodeNum = Number(info.myNodeNum);
        this.callbacks.onMyNodeInfo(this.myNodeNum);
        this.logPacket('MY_NODE_INFO', this.myNodeNum, 0xffffffff, undefined, undefined, `Local Node ID ${formatNodeHex(this.myNodeNum)}`, info);
      }
    });

    device.events.onNodeInfoPacket.subscribe((nodeInfo: any) => {
      const num = Number(nodeInfo?.num ?? 0);
      if (!num) return;
      const user = nodeInfo?.user ?? {};
      const metrics = nodeInfo?.deviceMetrics ?? {};
      const discovered: DiscoveredNode = {
        num,
        idHex: user.id || formatNodeHex(num),
        longName: user.longName || `Node ${formatNodeHex(num)}`,
        shortName: user.shortName || formatNodeHex(num).slice(-4),
        hwModel: String(user.hwModel ?? 'nRF52840'),
        lastHeard: nodeInfo?.lastHeard ? Number(nodeInfo.lastHeard) * 1000 : Date.now(),
        snr: typeof nodeInfo?.snr === 'number' ? nodeInfo.snr : 0,
        rssi: 0,
        hopsAway: typeof nodeInfo?.hopsAway === 'number' ? nodeInfo.hopsAway : 0,
        batteryLevel: typeof metrics.batteryLevel === 'number' ? metrics.batteryLevel : undefined,
        voltage: typeof metrics.voltage === 'number' ? metrics.voltage : undefined
      };
      this.callbacks.onNodeDiscovered(discovered);
      this.logPacket(
        'NODEINFO_APP',
        num,
        0xffffffff,
        discovered.snr,
        undefined,
        `${discovered.longName} (${discovered.shortName}) • HW ${discovered.hwModel}`,
        nodeInfo
      );
    });

    device.events.onTelemetryPacket.subscribe((pkt: any) => {
      const fromNum = Number(pkt?.from ?? this.myNodeNum ?? 0);
      const data = pkt?.data ?? {};
      const variant = data?.variant ?? {};

      // Handle DeviceMetrics (battery, voltage, channelUtilization, airUtilTx, uptime)
      const dm = variant?.case === 'deviceMetrics' ? variant.value : data?.deviceMetrics;
      if (dm) {
        const patch: Partial<TelemetrySnapshot> = {
          timestamp: Date.now()
        };
        if (typeof dm.batteryLevel === 'number') patch.batteryLevel = dm.batteryLevel;
        if (typeof dm.voltage === 'number') patch.voltage = Number(dm.voltage.toFixed(3));
        if (typeof dm.channelUtilization === 'number') patch.channelUtilization = Number(dm.channelUtilization.toFixed(2));
        if (typeof dm.airUtilTx === 'number') patch.airUtilTx = Number(dm.airUtilTx.toFixed(2));
        if (typeof dm.uptimeSeconds === 'number') patch.uptimeSeconds = Number(dm.uptimeSeconds);

        this.callbacks.onTelemetry(fromNum, patch);
        this.logPacket(
          'TELEMETRY_DEVICE',
          fromNum,
          0xffffffff,
          pkt?.rxSnr,
          pkt?.rxRssi,
          `Batt ${dm.batteryLevel ?? '--'}% (${dm.voltage ? Number(dm.voltage).toFixed(2) + 'V' : '--'}) • ChUtil ${dm.channelUtilization ? Number(dm.channelUtilization).toFixed(1) + '%' : '--'}`,
          pkt
        );
      }

      // Handle EnvironmentMetrics (temperature)
      const em = variant?.case === 'environmentMetrics' ? variant.value : data?.environmentMetrics;
      if (em && typeof em.temperature === 'number') {
        this.callbacks.onTelemetry(fromNum, {
          timestamp: Date.now(),
          temperatureC: Number(em.temperature.toFixed(1))
        });
      }

      // Handle PowerMetrics (INA219/INA3221 solar voltage & current if wired)
      const pm = variant?.case === 'powerMetrics' ? variant.value : data?.powerMetrics;
      if (pm) {
        const ch1V = typeof pm.ch1Voltage === 'number' ? pm.ch1Voltage : null;
        const ch1I = typeof pm.ch1Current === 'number' ? pm.ch1Current : null;
        const watts = ch1V !== null && ch1I !== null ? Number(((ch1V * ch1I) / 1000).toFixed(2)) : null;
        this.callbacks.onTelemetry(fromNum, {
          timestamp: Date.now(),
          chargeCurrentMa: ch1I !== null ? Math.round(ch1I) : null,
          solarWatts: watts
        });
      }
    });

    device.events.onMeshPacket.subscribe((meshPkt: any) => {
      const fromNum = Number(meshPkt?.from ?? 0);
      const toNum = Number(meshPkt?.to ?? 0);
      const rxSnr = typeof meshPkt?.rxSnr === 'number' ? meshPkt.rxSnr : undefined;
      const rxRssi = typeof meshPkt?.rxRssi === 'number' ? meshPkt.rxRssi : undefined;
      const hopStart = typeof meshPkt?.hopStart === 'number' ? meshPkt.hopStart : undefined;
      const hopLimit = typeof meshPkt?.hopLimit === 'number' ? meshPkt.hopLimit : undefined;
      const hopsAway = hopStart !== undefined && hopLimit !== undefined ? Math.max(0, hopStart - hopLimit) : 0;

      if (rxSnr !== undefined && rxRssi !== undefined && (rxSnr !== 0 || rxRssi !== 0)) {
        this.callbacks.onRfMetrics(fromNum, rxSnr, rxRssi, hopsAway);
      }

      this.logPacket(
        'MESH_PACKET',
        fromNum,
        toNum,
        rxSnr,
        rxRssi,
        `Packet from ${formatNodeHex(fromNum)} → ${toNum === 0xffffffff ? 'BROADCAST' : formatNodeHex(toNum)}`,
        meshPkt
      );
    });
  }

  private logPacket(
    portnum: string,
    fromNum: number,
    toNum: number,
    snr: number | undefined,
    rssi: number | undefined,
    summary: string,
    rawObj: unknown
  ) {
    this.callbacks.onPacketLog({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      time: new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      portnum,
      fromHex: formatNodeHex(fromNum),
      toHex: toNum === 0xffffffff ? 'BROADCAST' : formatNodeHex(toNum),
      snr,
      rssi,
      summary,
      rawJson: safeJsonStringify(rawObj)
    });
  }

  async sendTraceroute(destinationNodeNum: number): Promise<void> {
    if (!this.device) throw new Error('Connect a node via Bluetooth or USB first.');
    if (typeof (this.device as any).traceRoute === 'function') {
      await (this.device as any).traceRoute(destinationNodeNum);
    }
    this.logPacket(
      'TRACEROUTE_TX',
      this.myNodeNum ?? 0,
      destinationNodeNum,
      undefined,
      undefined,
      `Sent active Traceroute RF ping to ${formatNodeHex(destinationNodeNum)}`,
      { destination: formatNodeHex(destinationNodeNum) }
    );
  }

  async trigger1200BaudDfu(): Promise<void> {
    // First disconnect any active MeshDevice stream cleanly
    await this.disconnect();

    if (!('serial' in navigator)) {
      throw new Error('Web Serial is required for the 1200-baud DFU trigger.');
    }

    // Prompt user to select the USB serial port for the nRF52840 board
    const port = await (navigator as any).serial.requestPort();
    await port.open({ baudRate: 1200 });
    await new Promise((r) => setTimeout(r, 250));
    await port.close();
  }

  async disconnect(): Promise<void> {
    try {
      if (this.transport && typeof this.transport.disconnect === 'function') {
        await this.transport.disconnect();
      }
    } catch {
      // Ignore close errors if cable was already unplugged
    }
    this.device = null;
    this.transport = null;
    this.activeMode = null;
    this.callbacks.onStatusChange('disconnected', 'Disconnected');
  }
}
