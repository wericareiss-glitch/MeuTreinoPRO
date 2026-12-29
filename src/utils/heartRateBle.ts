/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface HeartRateReading {
  bpm: number;
  deviceName: string;
  timestamp: number;
}

export type HeartRateStatus = 'disconnected' | 'connecting' | 'connected' | 'unsupported';

interface BleCharacteristicLike {
  value?: DataView | null;
  startNotifications: () => Promise<BleCharacteristicLike>;
  stopNotifications: () => Promise<BleCharacteristicLike>;
  addEventListener: (type: string, listener: (e: Event) => void) => void;
  removeEventListener: (type: string, listener: (e: Event) => void) => void;
}

interface BleDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryService: (service: string | number) => Promise<{
        getCharacteristic: (char: string | number) => Promise<BleCharacteristicLike>;
      }>;
    }>;
    disconnect: () => void;
  };
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface NavigatorBluetoothLike {
  requestDevice: (options: {
    filters: Array<{ services: Array<string | number> }>;
    optionalServices?: Array<string | number>;
  }) => Promise<BleDeviceLike>;
}

/**
 * Decodifica o payload binário oficial Bluetooth SIG GATT Heart Rate Measurement (0x2A37).
 * Bit 0 de flags: 0 = UINT8 BPM no byte 1; 1 = UINT16 little-endian BPM nos bytes 1-2.
 */
export function parseHeartRateMeasurement(value: DataView): number | null {
  if (!value || value.byteLength < 2) return null;
  const flags = value.getUint8(0);
  const is16Bit = (flags & 0x01) !== 0;
  if (is16Bit) {
    if (value.byteLength < 3) return null;
    const bpm = value.getUint16(1, true);
    return bpm >= 25 && bpm <= 250 ? bpm : null;
  }
  const bpm = value.getUint8(1);
  return bpm >= 25 && bpm <= 250 ? bpm : null;
}

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { bluetooth?: NavigatorBluetoothLike };
  return Boolean(nav.bluetooth && typeof nav.bluetooth.requestDevice === 'function');
}

type HrListener = (state: {
  status: HeartRateStatus;
  bpm: number | null;
  deviceName: string | null;
}) => void;

/**
 * Gerenciador singleton de sensor cardíaco BLE (cintas Polar/Garmin/Magene/relógios compatíveis).
 * Mantém a conexão ativa entre a tela de Perfil e o Treino Ativo.
 */
class HeartRateBleManager {
  private device: BleDeviceLike | null = null;
  private characteristic: BleCharacteristicLike | null = null;
  private status: HeartRateStatus = isWebBluetoothSupported() ? 'disconnected' : 'unsupported';
  private bpm: number | null = null;
  private deviceName: string | null = null;
  private listeners = new Set<HrListener>();
  private connectAttemptSeq = 0;

  private handleValueChanged = (event: Event) => {
    const rawTarget = event.target;
    if (!rawTarget || typeof rawTarget !== 'object' || !('value' in rawTarget)) return;
    const rawValue = (rawTarget as { value?: unknown }).value;
    if (!(rawValue instanceof DataView)) return;
    const parsed = parseHeartRateMeasurement(rawValue);
    if (parsed !== null && parsed !== this.bpm) {
      this.bpm = parsed;
      this.emit();
    }
  };

  private handleDisconnected = () => {
    this.cleanupRefs();
    this.status = isWebBluetoothSupported() ? 'disconnected' : 'unsupported';
    this.bpm = null;
    this.deviceName = null;
    this.emit();
  };

  private cleanupRefs() {
    if (this.characteristic) {
      try {
        this.characteristic.removeEventListener('characteristicvaluechanged', this.handleValueChanged);
      } catch {
        // ignore
      }
      this.characteristic = null;
    }
    if (this.device) {
      try {
        this.device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
      } catch {
        // ignore
      }
      this.device = null;
    }
  }

  private emit() {
    const snapshot = this.getSnapshot();
    this.listeners.forEach((cb) => {
      try {
        cb(snapshot);
      } catch {
        // Ignore subscriber error so other listeners remain synced
      }
    });
  }

  getSnapshot() {
    return {
      status: this.status,
      bpm: this.bpm,
      deviceName: this.deviceName,
    };
  }

  subscribe(listener: HrListener): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private disconnectPreviousSilently() {
    if (this.characteristic) {
      try {
        void Promise.resolve(this.characteristic.stopNotifications()).catch(() => {});
      } catch {
        // ignore
      }
    }
    if (this.device?.gatt?.connected) {
      try {
        this.device.gatt.disconnect();
      } catch {
        // ignore
      }
    }
    this.cleanupRefs();
    this.bpm = null;
    this.deviceName = null;
  }

  private abortStaleDevice(device: BleDeviceLike | null, characteristic?: BleCharacteristicLike | null) {
    if (characteristic) {
      try {
        characteristic.removeEventListener('characteristicvaluechanged', this.handleValueChanged);
        void Promise.resolve(characteristic.stopNotifications()).catch(() => {});
      } catch {
        // ignore
      }
    }
    if (device) {
      try {
        device.removeEventListener('gattserverdisconnected', this.handleDisconnected);
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      } catch {
        // ignore
      }
    }
  }

  async connect(): Promise<{ ok: boolean; error?: string }> {
    if (!isWebBluetoothSupported()) {
      this.status = 'unsupported';
      this.emit();
      return { ok: false, error: 'unsupported' };
    }
    if (this.status === 'connecting') {
      return { ok: false, error: 'already_connecting' };
    }

    const attemptId = ++this.connectAttemptSeq;
    const isStale = () => this.connectAttemptSeq !== attemptId;
    const nav = navigator as Navigator & { bluetooth?: NavigatorBluetoothLike };
    const prevStatus = this.status;
    const hadConnectedDevice = Boolean(this.device?.gatt?.connected);
    let switchedDevice = false;
    let pendingDevice: BleDeviceLike | null = null;
    let pendingCharacteristic: BleCharacteristicLike | null = null;

    try {
      this.status = 'connecting';
      this.emit();

      const device = await nav.bluetooth!.requestDevice({
        filters: [{ services: ['heart_rate'] }],
      });
      pendingDevice = device;
      if (isStale()) {
        this.abortStaleDevice(device);
        return { ok: false, error: 'cancelled' };
      }

      switchedDevice = true;
      this.disconnectPreviousSilently();
      this.device = device;
      this.deviceName = device.name || 'Sensor BPM';
      device.addEventListener('gattserverdisconnected', this.handleDisconnected);

      const server = await device.gatt!.connect();
      if (isStale()) {
        this.abortStaleDevice(device);
        return { ok: false, error: 'cancelled' };
      }

      const service = await server.getPrimaryService('heart_rate');
      if (isStale()) {
        this.abortStaleDevice(device);
        return { ok: false, error: 'cancelled' };
      }

      const characteristic = await service.getCharacteristic('heart_rate_measurement');
      pendingCharacteristic = characteristic;
      if (isStale()) {
        this.abortStaleDevice(device, characteristic);
        return { ok: false, error: 'cancelled' };
      }

      this.characteristic = characteristic;
      characteristic.addEventListener('characteristicvaluechanged', this.handleValueChanged);
      await characteristic.startNotifications();
      if (isStale()) {
        this.abortStaleDevice(device, characteristic);
        return { ok: false, error: 'cancelled' };
      }

      this.status = 'connected';
      this.emit();
      return { ok: true };
    } catch (err) {
      if (isStale()) {
        this.abortStaleDevice(pendingDevice, pendingCharacteristic);
        return { ok: false, error: 'cancelled' };
      }
      const name = err instanceof Error ? err.name : '';
      if (!switchedDevice && (name === 'NotFoundError' || name === 'AbortError')) {
        this.status = hadConnectedDevice ? 'connected' : prevStatus;
        this.emit();
        return { ok: false, error: 'cancelled' };
      }
      this.disconnectPreviousSilently();
      this.status = 'disconnected';
      this.emit();
      if (name === 'NotFoundError' || name === 'AbortError') {
        return { ok: false, error: 'cancelled' };
      }
      return { ok: false, error: err instanceof Error ? err.message : 'connection_failed' };
    }
  }

  disconnect() {
    this.connectAttemptSeq += 1;
    this.disconnectPreviousSilently();
    this.status = isWebBluetoothSupported() ? 'disconnected' : 'unsupported';
    this.emit();
  }
}

export const heartRateBleManager = new HeartRateBleManager();
