import crypto from 'node:crypto';

/**
 * Namespace UUID dedicado para geracao deterministica (RFC 4122 UUID v5)
 * de entidades sintetizadas pelo pipeline ETL CR-006.
 */
export const CANARIO_MIGRATION_NAMESPACE = '8f2c7b1e-4d5a-4e3f-9a1b-2c3d4e5f6a7b';

function uuidToBytes(uuid: string): Buffer {
  const hex = uuid.replace(/-/g, '');
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) {
    throw new Error(`Namespace UUID invalido para UUIDv5: ${uuid}`);
  }
  return Buffer.from(hex, 'hex');
}

function bytesToUuid(bytes: Buffer): string {
  const hex = bytes.toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

/**
 * Gera um UUID v5 (SHA-1) deterministico segundo RFC 4122.
 */
export function uuidv5(name: string, namespace: string = CANARIO_MIGRATION_NAMESPACE): string {
  const namespaceBytes = uuidToBytes(namespace);
  const nameBytes = Buffer.from(name, 'utf8');
  const hash = crypto.createHash('sha1').update(namespaceBytes).update(nameBytes).digest();

  const bytes = Buffer.from(hash.subarray(0, 16));
  // Versao 5 (0101xxxx)
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  // Variante RFC 4122 (10xxxxxx)
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  return bytesToUuid(bytes);
}
